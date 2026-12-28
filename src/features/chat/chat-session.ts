import { loadConversation } from "./api";
import { type Message, toMessages } from "./messages";

/**
 * 보내고 첫 소식을 기다리는 sending, 답을 만드는 running, 중단을 요청한 stopping.
 * 서버가 질문을 받기 전에는 중단할 것이 없으므로 running일 때만 중단할 수 있다.
 */
export type Phase = "idle" | "sending" | "running" | "stopping";

type State = {
  /** 첫 질문을 보내기 전에는 null */
  id: string | null;
  messages: Message[];
  phase: Phase;
  /** 마지막으로 성공한 답변까지의 대화 상태 */
  checkpointId: string | null;
};

export type ChatSession = ReturnType<typeof createSession>;

/** 대화 하나의 화면 상태. 컴포넌트 밖에 있어서, 다른 대화를 보는 동안에도 답변을 계속 받는다. */
export function createSession(initial: Partial<State> = {}) {
  let state: State = { id: null, messages: [], phase: "idle", checkpointId: null, ...initial };
  const listeners = new Set<() => void>();
  const set = (change: Partial<State>) => {
    state = { ...state, ...change };
    listeners.forEach((notify) => notify());
  };
  return {
    get: () => state,
    set,
    updateMessages: (update: (messages: Message[]) => Message[]) => set({ messages: update(state.messages) }),
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
  };
}

/** 이 탭에서 답변을 받는 중인 대화. 돌아오면 서버에서 불러오지 않고 이것을 그대로 보여준다. */
const receiving = new Map<string, ChatSession>();
/** 이 탭에서 실패한 질문과 이유. 서버는 실패했다는 것만 알려준다. */
const failures = new Map<string, { question: string; text: string }>();

export const trackSession = {
  start(id: string, session: ChatSession) {
    receiving.set(id, session);
    failures.delete(id);
  },
  fail(id: string, question: string, text: string) {
    failures.set(id, { question, text });
  },
  end(id: string) {
    receiving.delete(id);
  },
};

const UNKNOWN_FAILURE = "답변을 만들지 못했어요. 질문을 수정해 다시 보내거나 새로 질문해 주세요.";

/** 없거나 이 방문자의 것이 아닌 대화면 null */
export async function openSession(id: string): Promise<ChatSession | null> {
  const current = receiving.get(id);
  if (current) return current;
  const conversation = await loadConversation(id);
  if (!conversation) return null;
  const { turns, steps, checkpointId } = conversation;
  const failure = failures.get(id);
  return createSession({
    id,
    checkpointId,
    messages: turns.flatMap((turn) =>
      toMessages(turn, steps[turn.traceId], failure?.question === turn.question ? failure.text : UNKNOWN_FAILURE),
    ),
  });
}
