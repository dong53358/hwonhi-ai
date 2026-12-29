import { randomUUID } from "node:crypto";
import { type BaseCheckpointSaver, Command, isInterrupted } from "@langchain/langgraph";
import { TraceCollector } from "@/server/tracing/collector";
import { toStep } from "@/server/tracing/steps";
import { dbTraceStore, type TraceStore } from "@/server/tracing/store";
import type { ChatListeners, ChatResult, Clarification, Conversation, Rewind, Turn } from "@/shared/chat";
import { answerAskUser } from "./ask-user";
import { createCheckpointer } from "./checkpointer";
import { newTurn, readGrounds, readTurns } from "./conversation";
import { createFakeServices } from "./fake-services";
import { buildChatGraph, type Services } from "./graph";
import { createGemini } from "./model";
import { cleanAnswer } from "./prompts";
import { readTavily } from "./read-page";
import { type ChatStateType, newQuestion } from "./state";
import { ChatConflictError, createDbThreadLock, isLockLost, type ThreadLock } from "./thread-lock";
import { fetchOpenMeteo } from "./weather";
import { searchTavily } from "./web-search";

type AskOptions = ChatListeners & {
  nickname?: string | null;
  /** 넘기면 대화를 그 시점으로 되돌린 뒤 질문한다 */
  rewind?: Rewind;
  /** 질문을 받아들였을 때 부른다. 질문을 고치면 대화의 첫 질문도 바뀔 수 있다. */
  onAccepted?: (firstQuestion: string) => Promise<void>;
  /** 대화가 하나도 없는 대화방의 질문을 받지 않았을 때 부른다. 다른 요청이 끼어들지 않게 잠금 안에서 부른다. */
  onRejected?: () => Promise<void>;
};

type RunOptions = {
  signal: AbortSignal;
  /** 이 시점에서 이어서 실행한다. null이면 최신 상태다. */
  from?: string | null;
  /** 중단했을 때 상태에 채울 값. saved는 이번 질문이 이미 상태에 저장됐는지다. */
  fillOnStop: (saved: boolean) => Partial<ChatStateType>;
};

export function createChat(checkpointer: BaseCheckpointSaver, store: TraceStore, services: Services, lock: ThreadLock) {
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
      /** 답변하지 못한 마지막 질문. 다시 열었을 때 보여주기만 하고 대화에는 넣지 않는다. */
      failedTurn: failed && !waiting ? state.history?.at(-1) : undefined,
      turns: readTurns(waiting ? { ...state, choice: null } : state, waiting),
      /** 다음 질문이 이어질 시점. 실패한 질문은 반쯤 진행된 상태를 남기므로 그 질문 직전으로 돌아간다. */
      checkpointId: ((failed ? state.history?.at(-1)?.before : config.configurable?.checkpoint_id) ?? null) as string | null,
    };
  }

  /** 멈췄던 trace에 이어서 기록한다. 추적 저장이 실패해 trace가 없으면 새로 만들어서라도 답변한다. */
  async function resumeCollector(
    threadId: string,
    { question, history }: Partial<ChatStateType>,
    listeners: ChatListeners,
    signal: AbortSignal,
  ) {
    const waitingId = await store.findWaitingTrace(threadId).catch((error) => {
      console.error("멈췄던 추적 기록을 찾지 못했습니다.", error);
      return null;
    });
    const collector = new TraceCollector(waitingId ?? randomUUID(), store, listeners, signal);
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
    { signal, from = null, fillOnStop }: RunOptions,
  ): Promise<ChatResult> {
    const { traceId } = collector;
    try {
      const running = graph.invoke(input, {
        configurable: { thread_id: threadId, checkpoint_id: from ?? undefined },
        callbacks: [collector],
        signal,
        // 앞 단계를 저장한 뒤에 다음 단계로 간다. 저장이 끝나기 전에 중단하면 찾은 출처가 사라진다.
        durability: "sync",
      });
      const result = await running.catch((error: unknown) => {
        if (isLockLost(signal)) throw signal.reason;
        if (signal.aborted) return null;
        throw error;
      });
      if (result === null) return await keepStopped(threadId, collector, from, fillOnStop);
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
      collector.failTrace(error);
      throw error;
    } finally {
      await collector.flush();
    }
  }

  /**
   * 중단한 질문을 그때까지 쓴 답변으로 마무리해, 새로고침해도 남고 다음 질문이 바로 이어지게 한다.
   * agent가 답변을 다 쓴 것처럼 저장하므로 그래프에 남은 할 일이 없다.
   */
  async function keepStopped(
    threadId: string,
    collector: TraceCollector,
    from: string | null,
    fillOnStop: RunOptions["fillOnStop"],
  ): Promise<ChatResult> {
    const { traceId } = collector;
    const { state } = await readThread(threadId);
    // 시작하자마자 중단하면 질문이 아직 저장되지 않아, 최신 상태가 앞의 질문일 수 있다
    const saved = state.history?.at(-1)?.traceId === traceId;
    const answer = cleanAnswer(collector.answer, state.searchResults?.length ?? 0);
    const config = await graph.updateState(
      { configurable: { thread_id: threadId, ...(!saved && from && { checkpoint_id: from }) } },
      { ...fillOnStop(saved), answer, stopped: true },
      "agent",
    );
    const stopped = await readThread(threadId);
    collector.cancelTrace(answer);
    return { status: "canceled", traceId, checkpointId: config.configurable!.checkpoint_id, answer, ...readGrounds(stopped.state) };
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
    ask: (threadId: string, question: string, { nickname = null, rewind, onAccepted, onRejected, ...listeners }: AskOptions = {}) =>
      lock.run(threadId, async (signal) => {
        const current = await readThread(threadId);
        const { checkpointId: before } = rewind ?? current;
        const collector = new TraceCollector(randomUUID(), store, listeners, signal);
        const accept = async () => {
          if (current.waiting && !rewind) throw new ChatConflictError("되물은 질문에 먼저 답해 주세요.");
          const input = await prepareInput(threadId, { question, nickname, traceId: collector.traceId, before });
          await onAccepted?.(input.history[0].question);
          return input;
        };
        const input = await accept().catch(async (error: unknown) => {
          if (!current.exists) await onRejected?.();
          throw error;
        });
        if (current.waiting) await cancelWaitingTrace(threadId);

        collector.startTrace({ threadId, question, nickname });
        return run(threadId, collector, input, { signal, from: before, fillOnStop: (saved) => (saved ? {} : input) });
      }),

    /** 되물은 질문에 답하고 멈춘 곳부터 이어서 실행한다 */
    choose: (threadId: string, choice: string, listeners: ChatListeners = {}) =>
      lock.run(threadId, async (signal) => {
        const { interrupted, waiting, state } = await readThread(threadId);
        if (!waiting) throw new ChatConflictError("답을 기다리는 질문이 없어요.");
        const collector = await resumeCollector(threadId, state, listeners, signal);
        // 추적 기록을 새로 만들었을 수 있어 대화 기록의 링크도 맞춘다
        const history = (state.history ?? []).map((turn, index, all) =>
          index === all.length - 1 ? { ...turn, traceId: collector.traceId } : turn,
        );
        const options: RunOptions = { signal, fillOnStop: () => ({ choice, history }) };
        if (interrupted) return run(threadId, collector, new Command({ resume: choice, update: { history } }), options);
        // 이미 재개했다가 실패했으므로, 새로 고른 답으로 바꾸고 되묻기 다음부터 다시 실행한다
        const update = { choice, history, messages: answerAskUser(state.messages, choice), searchResults: null, searchFailed: null, weather: null, weatherFailed: null, pages: null };
        await graph.updateState({ configurable: { thread_id: threadId } }, update, "askUser");
        return run(threadId, collector, null, options);
      }),

    /** 처리 중인 질문을 중단한다. 그때까지의 답변은 ask나 choose의 결과로 나간다. 처리 중인 것이 없으면 false */
    stop: (threadId: string) => lock.stop(threadId),

    /**
     * 대화를 지운다. 답을 만드는 중이면 지운 뒤에 다시 저장될 수 있어 거절한다.
     * dropRecords는 대화방과 실행 기록을 지운다. 앞에서 실패해도 목록에 남아 다시 지울 수 있게 마지막에 부른다.
     */
    remove: (threadId: string, dropRecords: () => Promise<void>) =>
      lock
        .run(threadId, async () => {
          await checkpointer.deleteThread(threadId);
          await dropRecords();
        })
        .catch((error: unknown) => {
          throw error instanceof ChatConflictError ? new ChatConflictError("답변을 만들고 있어요. 답변이 끝난 뒤 지워 주세요.") : error;
        }),

    /** 지금까지의 대화. 처리 중인 요청이 있으면 끝난 뒤에 읽어, 답변을 기다리다 새로고침해도 답변이 보인다. */
    async load(threadId: string): Promise<Conversation> {
      await lock.waitForEnd(threadId);
      await store.closeBroken(threadId);
      const { turns: answered, failedTurn, checkpointId } = await readThread(threadId);
      const turns = failedTurn ? [...answered, { ...failedTurn, failed: true }] : answered;
      return { turns, steps: await loadSteps(turns), checkpointId };
    },
  };
}

let chat: ReturnType<typeof createChat> | undefined;

export function getChat() {
  return (chat ??= createChat(createCheckpointer(), dbTraceStore, getServices(), createDbThreadLock()));
}

function getServices(): Services {
  // 브라우저 테스트가 무료 한도를 쓰지 않게 한다
  if (process.env.FAKE_AI === "1") return createFakeServices(100);
  return { model: createGemini(), search: searchTavily, weather: fetchOpenMeteo, readPages: readTavily };
}
