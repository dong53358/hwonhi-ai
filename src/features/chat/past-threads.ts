import { useSyncExternalStore } from "react";
import type { PastThread } from "@/shared/chat";
import { deleteConversation, loadThreads } from "./api";

/** threads는 처음 불러오기 전까지 null이다 */
type State = { threads: PastThread[] | null; failed: boolean };

let saved: State = { threads: null, failed: false };
/** 방금 질문해 서버의 목록에는 아직 없을 수 있는 대화 */
const asked = new Map<string, PastThread>();
let state = saved;
let latest = 0;
const listeners = new Set<() => void>();

function publish() {
  // 목록을 불러오기 전에 방금 질문한 대화만 보여주면 나머지가 사라진 것처럼 보인다
  const threads = saved.threads && [...asked.values(), ...saved.threads.filter((t) => !asked.has(t.id))].toSorted((a, b) => b.askedAt - a.askedAt);
  state = { ...saved, threads };
  listeners.forEach((notify) => notify());
}

/** 이 방문자의 지난 대화. 목록은 서버에 있고 여기서는 받아 둔 것을 보여주기만 한다. */
export const pastThreads = {
  get: () => state,

  /** 여러 번 불러도 마지막에 부른 결과만 쓴다. 실패하면 앞에 받아 둔 목록을 그대로 둔다. */
  async refresh() {
    const order = ++latest;
    const threads = await loadThreads().catch(() => null);
    if (order !== latest) return;
    saved = threads ? { threads, failed: false } : { ...saved, failed: true };
    publish();
  },

  /** 답변을 기다리지 않고 방금 질문한 대화를 맨 위에 둔다 */
  addAsked(id: string, title: string) {
    asked.set(id, { id, title, askedAt: Date.now(), waiting: false });
    publish();
  },

  /** 답변이 끝나면 서버의 목록으로 바꾼다 */
  async finishAsked(id: string) {
    const finished = asked.get(id);
    await pastThreads.refresh();
    // 불러오는 사이에 또 질문했으면 그대로 둔다
    if (saved.failed || asked.get(id) !== finished) return;
    asked.delete(id);
    publish();
  },

  /** 서버에서 지운 뒤 목록에서도 뺀다. 지우지 못하면 에러를 던진다. */
  async remove(id: string) {
    await deleteConversation(id);
    asked.delete(id);
    saved = { ...saved, threads: saved.threads && saved.threads.filter((t) => t.id !== id) };
    publish();
    // 지우기 전에 부른 목록이 늦게 와서 되살리지 않게 새로 부른다
    void pastThreads.refresh();
  },

  /** 다른 탭에서 한 대화도 보이게, 이 탭으로 돌아올 때마다 다시 불러온다 */
  watch() {
    const refresh = () => void pastThreads.refresh();
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  },
};

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

const NOT_LOADED: State = { threads: null, failed: false };
export const usePastThreads = () => useSyncExternalStore(subscribe, pastThreads.get, () => NOT_LOADED);
