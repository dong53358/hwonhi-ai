import { BaseCallbackHandler } from "@langchain/core/callbacks/base";
import type { Serialized } from "@langchain/core/load/serializable";
import { AIMessage, type BaseMessage, isBaseMessage } from "@langchain/core/messages";
import type { LLMResult } from "@langchain/core/outputs";
import { isGraphInterrupt } from "@langchain/langgraph";
import { isLockLost } from "@/server/agent/thread-lock";
import type { ChatListeners } from "@/shared/chat";
import { toStep } from "./steps";
import type { NewSpan, NewTrace, SpanPatch, TraceStore } from "./store";

type Metadata = Record<string, unknown>;

/**
 * 그래프 실행 중에 오는 콜백을 trace 하나에 모아 저장한다.
 * 저장은 순서대로 뒤에서 처리하고, 실패해도 그래프 실행을 막지 않는다.
 */
export class TraceCollector extends BaseCallbackHandler {
  name = "hwonhi-trace-collector";
  // 끄면 콜백이 답변보다 늦게 올 수 있어 flush()가 일부를 놓친다
  awaitHandlers = true;

  private queue: Promise<unknown> = Promise.resolve();
  /** 저장하기로 한 단계. 건너뛴 단계의 종료 콜백을 거르는 데 쓴다 */
  private openSpans = new Map<string, NewSpan>();

  /** 지금까지 받은 답변 글자. 중단하면 여기까지가 답변이 된다. */
  answer = "";
  private closed = false;

  constructor(
    readonly traceId: string,
    private readonly store: TraceStore,
    /** 저장을 기다리지 않고 바로 알린다 */
    private readonly listeners: ChatListeners = {},
    /** 사용자가 중단하면 켜진다. 그 뒤에 온 에러는 실패가 아니라 중단이다. */
    private readonly signal?: AbortSignal,
  ) {
    super();
  }

  startTrace(trace: Required<Pick<NewTrace, "threadId" | "question" | "nickname">>) {
    const startedAt = new Date();
    this.enqueue(() => this.store.insertTrace({ ...trace, id: this.traceId, startedAt }));
  }

  /** 답을 기다리며 멈췄던 trace에 이어서 기록한다 */
  resumeTrace() {
    this.enqueue(() => this.store.updateTrace(this.traceId, { status: "running", endedAt: null }));
  }

  finishTrace(status: "waiting" | "success" | "error" | "canceled", answer: string | null = null) {
    // 답을 기다리는 것은 아직 끝난 것이 아니다
    const endedAt = status === "waiting" ? null : new Date();
    this.enqueue(() => this.store.updateTrace(this.traceId, { status, answer, endedAt }));
  }

  /** 중단하면 그래프는 하던 단계를 기다리지 않고 끝나므로, 끝나지 않은 단계를 여기서 닫는다 */
  cancelTrace(answer: string) {
    for (const id of [...this.openSpans.keys()]) this.cancelSpan(id);
    this.closed = true;
    // 쓰기 전에 중단했으면 답변이 없는 것이다
    this.finishTrace("canceled", answer || null);
  }

  /** 잠금을 잃어 멈추면 하던 단계의 에러 콜백이 오지 않을 수 있어, 남은 단계도 실패로 닫는다 */
  failTrace(error: unknown) {
    for (const id of [...this.openSpans.keys()]) this.endSpan(id, { status: "error", error: String(error) });
    this.closed = true;
    this.finishTrace("error");
  }

  /** 지금까지 쌓인 저장이 끝날 때까지 기다린다. 저장에 실패해도 에러를 던지지 않는다. */
  async flush() {
    await this.queue;
  }

  // @langchain/core 1.5의 타입 선언은 네 번째 인자를 runType이라고 하지만, 실제로는 parentRunId가 온다.
  // 순서가 바뀌면 collector.test.ts의 트리 테스트가 실패한다.
  handleChainStart(
    _chain: Serialized,
    inputs: unknown,
    runId: string,
    parentRunId?: string,
    tags: string[] = [],
    metadata: Metadata = {},
    _runType?: string,
    runName?: string,
  ) {
    // 최상위 실행은 trace가 대신한다
    if (!parentRunId || tags.includes("langsmith:hidden")) return;

    const input = summarizeState(inputs);
    const node = String(metadata.langgraph_node);
    if (tags.some((tag) => tag.startsWith("graph:step:"))) {
      this.startSpan({ id: runId, parentId: parentRunId, kind: "node", name: node, input }, metadata);
    } else if (runName === "RunnableLambda") {
      // 조건 분기에는 이름이 없어서 어느 노드 뒤의 분기인지 적는다
      this.startSpan({ id: runId, parentId: parentRunId, kind: "branch", name: node, input }, metadata);
    }
  }

  handleChainEnd(output: unknown, runId: string) {
    this.endSpan(runId, { status: "success", output: summarizeState(output) });
  }

  handleChainError(error: unknown, runId: string) {
    if (isGraphInterrupt(error)) {
      this.endSpan(runId, { status: "waiting", output: error.interrupts[0]?.value });
    } else {
      this.failSpan(runId, error);
    }
  }

  handleToolStart(
    _tool: Serialized,
    input: string,
    runId: string,
    parentRunId?: string,
    _tags?: string[],
    metadata: Metadata = {},
    runName?: string,
  ) {
    this.startSpan(
      { id: runId, parentId: parentRunId, kind: "tool", name: runName ?? "tool", input: parseJson(input) },
      metadata,
    );
  }

  handleToolEnd(output: unknown, runId: string) {
    this.endSpan(runId, { status: "success", output });
  }

  handleToolError(error: unknown, runId: string) {
    this.failSpan(runId, error);
  }

  // 모델의 단계 이름은 어느 모델이든 같게 두고, 모델 이름은 따로 저장한다
  handleChatModelStart(
    _model: Serialized,
    [messages]: BaseMessage[][],
    runId: string,
    parentRunId?: string,
    _extra?: unknown,
    _tags?: string[],
    metadata: Metadata = {},
  ) {
    const input = messages.map(readMessage);
    const model = typeof metadata.ls_model_name === "string" ? metadata.ls_model_name : null;
    this.startSpan({ id: runId, parentId: parentRunId, kind: "llm", name: "callModel", input, model }, metadata);
  }

  handleLLMEnd({ generations }: LLMResult, runId: string) {
    const [generation] = generations[0];
    const message = "message" in generation ? (generation.message as AIMessage) : undefined;
    const usage = message?.usage_metadata;
    this.endSpan(runId, {
      status: "success",
      output: { text: generation.text || null, ...readToolCalls(message) },
      inputTokens: usage?.input_tokens ?? null,
      outputTokens: usage?.output_tokens ?? null,
    });
  }

  handleLLMError(error: unknown, runId: string) {
    this.failSpan(runId, error);
  }

  handleLLMNewToken(token: string, _index: unknown, runId: string) {
    const parentId = this.openSpans.get(runId)?.parentId;
    if (!token || !parentId || this.openSpans.get(parentId)?.name !== "agent") return;
    this.answer += token;
    this.listeners.onText?.(token);
  }

  private startSpan(span: Omit<NewSpan, "traceId" | "startedAt" | "step">, metadata: Metadata) {
    if (this.closed) return;
    const row: NewSpan = {
      ...span,
      traceId: this.traceId,
      step: typeof metadata.langgraph_step === "number" ? metadata.langgraph_step : null,
      input: toJson(span.input),
      startedAt: new Date(),
    };
    // 다음 노드로 넘어갔으면 앞에서 쓴 글은 도구를 부르며 덧붙인 말이라 답변이 아니다
    if (row.kind === "node") this.answer = "";
    this.openSpans.set(row.id, row);
    this.report(row);
    this.enqueue(() => this.store.insertSpan(row));
  }

  private endSpan(id: string, patch: SpanPatch) {
    const started = this.openSpans.get(id);
    if (!started) return;
    this.openSpans.delete(id);
    const row = { ...patch, output: toJson(patch.output), endedAt: new Date() };
    this.report({ ...started, ...row });
    this.enqueue(() => this.store.updateSpan(id, row));
  }

  private failSpan(id: string, error: unknown) {
    if (this.signal?.aborted && !isLockLost(this.signal)) this.cancelSpan(id);
    else this.endSpan(id, { status: "error", error: String(error) });
  }

  private cancelSpan(id: string) {
    // 답변을 쓰던 AI 단계에는 그때까지 쓴 글을 남긴다
    const writing = this.openSpans.get(id)?.kind === "llm" && this.answer;
    this.endSpan(id, { status: "canceled", output: writing ? { text: this.answer } : null });
  }

  private report(span: NewSpan) {
    const step = this.listeners.onStep && toStep(span);
    if (step) this.listeners.onStep?.(step);
  }

  private enqueue(save: () => Promise<unknown>) {
    this.queue = this.queue
      .then(save)
      .catch((error) => console.error(`추적 저장에 실패했습니다. (trace ${this.traceId})`, error));
  }
}

/** 대화 기록은 모든 단계의 입력에 똑같이 들어오고 계속 길어지므로 개수만 남긴다. 메시지는 읽을 수 있는 값만 남긴다. */
function summarizeState(state: unknown): unknown {
  if (typeof state !== "object" || state === null || Array.isArray(state)) return state;
  const { history, messages } = state as Record<string, unknown>;
  return {
    ...state,
    ...(Array.isArray(history) && { history: `질문 ${history.length}개 (내용 생략)` }),
    ...(Array.isArray(messages) && { messages: messages.map((m) => (isBaseMessage(m) ? readMessage(m) : m)) }),
  };
}

const readMessage = (message: BaseMessage) => ({ role: message.type, content: message.text, ...readToolCalls(message) });

/** AI가 부른 도구와 넘긴 값. 부르지 않았으면 비어 있다. */
function readToolCalls(message: BaseMessage | undefined) {
  const calls = AIMessage.isInstance(message) ? (message.tool_calls ?? []) : [];
  return calls.length > 0 ? { toolCalls: calls.map(({ name, args }) => ({ name, args })) } : {};
}

/**
 * 저장은 나중에 하므로 지금 값을 복사해 둔다. JSON으로 바꿀 수 없는 값 때문에 실행이 멈추면 안 된다.
 * Postgres는 NUL과 반만 남은 이모지를 받지 않고, 그러면 단계가 "실행 중"으로 남으므로 바꿔서 저장한다.
 */
function toJson(value: unknown): unknown {
  try {
    return JSON.parse(JSON.stringify(value ?? null, (_, v) => (typeof v === "string" ? v.replaceAll("\0", "").toWellFormed() : v)));
  } catch {
    return String(value);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
