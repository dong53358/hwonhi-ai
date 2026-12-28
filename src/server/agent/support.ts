import { randomUUID } from "node:crypto";
import { type BaseCheckpointSaver, Command, isInterrupted } from "@langchain/langgraph";
import { TraceCollector } from "@/server/tracing/collector";
import { dbTraceStore, type TraceStore } from "@/server/tracing/store";
import type { ChatResult, RefundApprovalRequest, Rewind } from "@/shared/chat";
import { createCheckpointer } from "./checkpointer";
import { buildSupportGraph } from "./graph";
import { newConversation, newQuestion, type SupportStateType } from "./state";

/** 지금 대화 상태에서는 받을 수 없는 요청. 메시지를 화면에 그대로 보여준다. */
export class ChatConflictError extends Error {
  name = "ChatConflictError";
}

// 라우트마다 모듈이 따로 로드될 수 있어 globalThis에 둔다. 서버가 여러 대면 DB 잠금으로 바꿔야 한다.
const globalForChat = globalThis as typeof globalThis & { busyThreads?: Set<string> };
const busyThreads = (globalForChat.busyThreads ??= new Set());

/** 승인 버튼을 두 번 눌러 환불이 두 번 되는 일을 막는다 */
async function withThreadLock<T>(threadId: string, run: () => Promise<T>) {
  if (busyThreads.has(threadId)) throw new ChatConflictError("앞의 요청을 처리하고 있어요. 잠시만 기다려 주세요.");
  busyThreads.add(threadId);
  try {
    return await run();
  } finally {
    busyThreads.delete(threadId);
  }
}

export function createSupport(checkpointer: BaseCheckpointSaver, store: TraceStore) {
  const graph = buildSupportGraph(checkpointer);

  /** 이 대화방이 승인을 기다리고 있으면 멈춘 질문을 돌려준다. 추적 기록이 아니라 LangGraph의 상태로 판단한다. */
  async function findWaitingQuestion(threadId: string) {
    const { tasks, values } = await graph.getState({ configurable: { thread_id: threadId } });
    return tasks.some((task) => task.interrupts.length > 0) ? (values as SupportStateType).question : null;
  }

  async function latestCheckpointId(threadId: string): Promise<string> {
    const { config } = await graph.getState({ configurable: { thread_id: threadId } });
    return config.configurable!.checkpoint_id;
  }

  /** 멈췄던 trace에 이어서 기록한다. 추적 저장이 실패해 trace가 없으면 새로 만들어서라도 승인은 처리한다. */
  async function resumeCollector(threadId: string, question: string) {
    const waitingId = await store.findWaitingTrace(threadId).catch((error) => {
      console.error("멈췄던 추적 기록을 찾지 못했습니다.", error);
      return null;
    });
    const collector = new TraceCollector(waitingId ?? randomUUID(), store);
    if (waitingId) collector.resumeTrace();
    else collector.startTrace(threadId, question);
    return collector;
  }

  /** 고치기 전 질문이 승인을 기다리고 있었다면 그 실행은 더 이어지지 않으므로 취소로 남긴다 */
  async function cancelWaitingTrace(threadId: string) {
    try {
      const id = await store.findWaitingTrace(threadId);
      if (id) await store.updateTrace(id, { status: "canceled", endedAt: new Date() });
    } catch (error) {
      console.error("멈췄던 추적 기록을 취소로 바꾸지 못했습니다.", error);
    }
  }

  /** 대화를 되돌린 시점에서 갈라져 나온다. 그 뒤의 대화는 체크포인트에 남지만 더 이상 이어지지 않는다. */
  async function rewindTo({ checkpointId }: Rewind, threadId: string, question: string) {
    if (checkpointId === null) return { input: newConversation(question), checkpointId: undefined };
    const target = await graph.getState({ configurable: { thread_id: threadId, checkpoint_id: checkpointId } });
    // 없는 체크포인트를 넘기면 LangGraph가 에러 없이 빈 상태로 시작한다
    if (!target.metadata) throw new ChatConflictError("되돌아갈 대화를 찾지 못했어요. 새 대화를 시작해 주세요.");
    return { input: newQuestion(question), checkpointId };
  }

  async function run(
    threadId: string,
    collector: TraceCollector,
    input: Parameters<typeof graph.invoke>[0],
    fromCheckpointId?: string,
  ): Promise<ChatResult> {
    const { traceId } = collector;
    try {
      const result = await graph.invoke(input, {
        configurable: { thread_id: threadId, checkpoint_id: fromCheckpointId },
        callbacks: [collector],
      });
      const checkpointId = await latestCheckpointId(threadId);
      // 최상위 종료 콜백에는 __interrupt__가 없어서 실행 결과로 판단한다
      if (isInterrupted<RefundApprovalRequest>(result)) {
        collector.finishTrace("waiting");
        return { status: "waiting", traceId, checkpointId, approval: result.__interrupt__[0].value! };
      }
      if (result.answer === null) throw new Error("그래프가 답변 없이 끝났습니다.");
      collector.finishTrace("success", result.answer);
      return { status: "success", traceId, checkpointId, answer: result.answer };
    } catch (error) {
      collector.finishTrace("error");
      throw error;
    } finally {
      await collector.flush();
    }
  }

  return {
    /** rewind를 넘기면 대화를 그 시점으로 되돌린 뒤 질문한다 */
    ask: (threadId: string, question: string, rewind?: Rewind) =>
      withThreadLock(threadId, async () => {
        const waiting = (await findWaitingQuestion(threadId)) !== null;
        if (waiting && !rewind) throw new ChatConflictError("환불을 승인하거나 거절한 뒤에 질문해 주세요.");
        const start = rewind
          ? await rewindTo(rewind, threadId, question)
          : { input: newQuestion(question), checkpointId: undefined };
        if (waiting) await cancelWaitingTrace(threadId);

        const collector = new TraceCollector(randomUUID(), store);
        collector.startTrace(threadId, question);
        return run(threadId, collector, start.input, start.checkpointId);
      }),

    decide: (threadId: string, approved: boolean) =>
      withThreadLock(threadId, async () => {
        const question = await findWaitingQuestion(threadId);
        if (question === null) throw new ChatConflictError("승인을 기다리는 환불이 없어요.");
        const collector = await resumeCollector(threadId, question);
        return run(threadId, collector, new Command({ resume: approved }));
      }),
  };
}

let support: ReturnType<typeof createSupport> | undefined;

export function getSupport() {
  return (support ??= createSupport(createCheckpointer(), dbTraceStore));
}
