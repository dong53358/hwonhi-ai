import { randomUUID } from "node:crypto";
import { type BaseCheckpointSaver, Command, isInterrupted } from "@langchain/langgraph";
import { TraceCollector } from "@/server/tracing/collector";
import { toStep } from "@/server/tracing/steps";
import { dbTraceStore, type TraceStore } from "@/server/tracing/store";
import type { ChatResult, Clarification, Conversation, Rewind, Step, Turn } from "@/shared/chat";
import { createCheckpointer } from "./checkpointer";
import { newTurn, readGrounds, readTurns } from "./conversation";
import { createFakeServices } from "./fake-services";
import { buildChatGraph, type Services } from "./graph";
import { createGemini } from "./model";
import { type ChatStateType, newQuestion } from "./state";
import { searchTavily } from "./web-search";

/** 지금 대화 상태에서는 받을 수 없는 요청. 메시지를 화면에 그대로 보여준다. */
export class ChatConflictError extends Error {
  name = "ChatConflictError";
}

// 라우트마다 모듈이 따로 로드될 수 있어 globalThis에 둔다. 서버가 여러 대면 DB 잠금으로 바꿔야 한다.
const globalForChat = globalThis as typeof globalThis & { runningThreads?: Map<string, Promise<unknown>> };
const runningThreads = (globalForChat.runningThreads ??= new Map());

/** 버튼을 두 번 눌러 같은 질문이 두 번 처리되는 일을 막는다 */
async function withThreadLock<T>(threadId: string, run: () => Promise<T>) {
  if (runningThreads.has(threadId)) throw new ChatConflictError("앞의 요청을 처리하고 있어요. 잠시만 기다려 주세요.");
  const running = run();
  runningThreads.set(threadId, running);
  try {
    return await running;
  } finally {
    runningThreads.delete(threadId);
  }
}

/** 단계가 시작하거나 끝날 때마다 불린다 */
type OnStep = (step: Step) => void;

type AskOptions = {
  nickname?: string | null;
  /** 넘기면 대화를 그 시점으로 되돌린 뒤 질문한다 */
  rewind?: Rewind;
  onStep?: OnStep;
};

export function createChat(checkpointer: BaseCheckpointSaver, store: TraceStore, services: Services) {
  const graph = buildChatGraph(checkpointer, services);

  /** 대화방의 상태를 읽는다. 추적 기록이 아니라 LangGraph의 상태로 판단한다. checkpointId가 없으면 최신 상태다. */
  async function readThread(threadId: string, checkpointId?: string) {
    const { tasks, values, config, metadata } = await graph.getState({
      configurable: { thread_id: threadId, checkpoint_id: checkpointId },
    });
    const state = values as Partial<ChatStateType>;
    const interrupted = tasks.some((task) => task.interrupts.length > 0);
    // 질문을 시작할 때 answer를 null로 비우므로, 기다리지도 않는데 null이면 중간에 실패한 것이다
    const failed = !interrupted && state.answer === null;
    // 되물은 답을 받은 뒤에 실패했으면 다시 고를 수 있게 기다리는 상태로 본다
    const waiting = interrupted || (failed && Boolean(state.clarification));
    return {
      exists: metadata !== undefined,
      state,
      interrupted,
      waiting,
      turns: readTurns(waiting ? { ...state, choice: null } : state, waiting),
      /** 다음 질문이 이어질 시점. 실패한 질문은 반쯤 진행된 상태를 남기므로 그 질문 직전으로 돌아간다. */
      checkpointId: ((failed ? state.history?.at(-1)?.before : config.configurable?.checkpoint_id) ?? null) as string | null,
    };
  }

  /** 멈췄던 trace에 이어서 기록한다. 추적 저장이 실패해 trace가 없으면 새로 만들어서라도 답변한다. */
  async function resumeCollector(threadId: string, { question, history }: Partial<ChatStateType>, onStep?: OnStep) {
    const waitingId = await store.findWaitingTrace(threadId).catch((error) => {
      console.error("멈췄던 추적 기록을 찾지 못했습니다.", error);
      return null;
    });
    const collector = new TraceCollector(waitingId ?? randomUUID(), store, onStep);
    if (waitingId) collector.resumeTrace();
    else collector.startTrace({ threadId, question: question!, nickname: history?.at(-1)?.nickname ?? null });
    return collector;
  }

  /** 고치기 전 질문이 사용자의 답을 기다리고 있었다면 그 실행은 더 이어지지 않으므로 취소로 남긴다 */
  async function cancelWaitingTrace(threadId: string) {
    try {
      const id = await store.findWaitingTrace(threadId);
      if (id) await store.updateTrace(id, { status: "canceled", endedAt: new Date() });
    } catch (error) {
      console.error("멈췄던 추적 기록을 취소로 바꾸지 못했습니다.", error);
    }
  }

  /** before 시점에 질문을 이어 붙인다. 그 뒤의 대화는 체크포인트에 남지만 더 이상 이어지지 않는다. */
  async function prepareInput(threadId: string, asked: Pick<Turn, "question" | "nickname" | "traceId" | "before">) {
    const { question, before } = asked;
    const turn = newTurn(asked);
    if (before === null) return { ...newQuestion(question), history: [turn] };
    const base = await readThread(threadId, before);
    // 없는 체크포인트를 넘기면 LangGraph가 에러 없이 빈 상태로 시작한다
    if (!base.exists || base.waiting) {
      throw new ChatConflictError("되돌아갈 대화를 찾지 못했어요. 새 대화를 시작해 주세요.");
    }
    return { ...newQuestion(question), history: [...base.turns, turn] };
  }

  async function run(
    threadId: string,
    collector: TraceCollector,
    input: Parameters<typeof graph.invoke>[0],
    fromCheckpointId: string | null = null,
  ): Promise<ChatResult> {
    const { traceId } = collector;
    try {
      const result = await graph.invoke(input, {
        configurable: { thread_id: threadId, checkpoint_id: fromCheckpointId ?? undefined },
        callbacks: [collector],
      });
      const latest = await graph.getState({ configurable: { thread_id: threadId } });
      const checkpointId: string = latest.config.configurable!.checkpoint_id;
      // 최상위 종료 콜백에는 __interrupt__가 없어서 실행 결과로 판단한다
      if (isInterrupted<Clarification>(result)) {
        collector.finishTrace("waiting");
        return { status: "waiting", traceId, checkpointId, clarification: result.__interrupt__[0].value! };
      }
      if (result.answer === null) throw new Error("그래프가 답변 없이 끝났습니다.");
      collector.finishTrace("success", result.answer);
      return { status: "success", traceId, checkpointId, answer: result.answer, ...readGrounds(result) };
    } catch (error) {
      collector.finishTrace("error");
      throw error;
    } finally {
      await collector.flush();
    }
  }

  async function loadSteps(turns: Turn[]): Promise<Conversation["steps"]> {
    if (turns.length === 0) return {};
    try {
      const steps: Conversation["steps"] = {};
      for (const span of await store.listSpans(turns.map((turn) => turn.traceId))) {
        const step = toStep(span);
        if (step) (steps[span.traceId] ??= []).push(step);
      }
      return steps;
    } catch (error) {
      // 과정을 못 읽어도 대화는 보여준다
      console.error("실행 단계를 불러오지 못했습니다.", error);
      return {};
    }
  }

  return {
    ask: (threadId: string, question: string, { nickname = null, rewind, onStep }: AskOptions = {}) =>
      withThreadLock(threadId, async () => {
        const current = await readThread(threadId);
        if (current.waiting && !rewind) throw new ChatConflictError("되물은 질문에 먼저 답해 주세요.");
        const { checkpointId: before } = rewind ?? current;
        const collector = new TraceCollector(randomUUID(), store, onStep);
        const input = await prepareInput(threadId, { question, nickname, traceId: collector.traceId, before });
        if (current.waiting) await cancelWaitingTrace(threadId);

        collector.startTrace({ threadId, question, nickname });
        return run(threadId, collector, input, before);
      }),

    /** 되물은 질문에 답하고 멈춘 곳부터 이어서 실행한다 */
    choose: (threadId: string, choice: string, onStep?: OnStep) =>
      withThreadLock(threadId, async () => {
        const { interrupted, waiting, state } = await readThread(threadId);
        if (!waiting) throw new ChatConflictError("답을 기다리는 질문이 없어요.");
        const collector = await resumeCollector(threadId, state, onStep);
        // 추적 기록을 새로 만들었을 수 있어 대화 기록의 링크도 맞춘다
        const history = (state.history ?? []).map((turn, index, all) =>
          index === all.length - 1 ? { ...turn, traceId: collector.traceId } : turn,
        );
        if (interrupted) return run(threadId, collector, new Command({ resume: choice, update: { history } }));
        // 이미 재개했다가 실패했으므로, 새로 고른 답으로 바꾸고 되묻기 다음부터 다시 실행한다
        const update = { choice, history, searchResults: null, searchFailed: null };
        await graph.updateState({ configurable: { thread_id: threadId } }, update, "askUser");
        return run(threadId, collector, null);
      }),

    /** 지금까지의 대화. 처리 중인 요청이 있으면 끝난 뒤에 읽어, 답변을 기다리다 새로고침해도 답변이 보인다. */
    async load(threadId: string): Promise<Conversation> {
      await runningThreads.get(threadId)?.catch(() => {});
      const { turns, checkpointId } = await readThread(threadId);
      return { turns, steps: await loadSteps(turns), checkpointId };
    },
  };
}

let chat: ReturnType<typeof createChat> | undefined;

export function getChat() {
  return (chat ??= createChat(createCheckpointer(), dbTraceStore, getServices()));
}

function getServices(): Services {
  // 브라우저 테스트가 무료 한도를 쓰지 않게 한다
  if (process.env.FAKE_AI === "1") return createFakeServices(100);
  return { model: createGemini(), search: searchTavily };
}
