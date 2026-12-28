import { attempt } from "./saved-thread";

const KEY = "hwonhi:pastThreads";
export const MAX_PAST_THREADS = 50;

export type PastThread = {
  id: string;
  /** 대화의 첫 질문 */
  title: string;
  /** 마지막으로 질문한 시각(ms) */
  askedAt: number;
  /** 되물은 질문이 답을 기다리는지 */
  waiting: boolean;
};

/**
 * 이 브라우저에서 한 대화의 목록. 목록만 브라우저에 두고, 대화를 열어도 되는지는 서버가 쿠키로 확인한다.
 * 내용은 저장하지 않고, 열 때 서버에서 불러온다. 탭끼리 함께 쓰므로 늘 새로 읽은 뒤 고친다.
 */
export const pastThreads = {
  /** 최근에 질문한 순서 */
  list(): PastThread[] {
    const saved = attempt(() => JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown);
    return Array.isArray(saved) ? saved.filter(isPastThread) : [];
  },

  /** 있으면 고치고 없으면 추가한다. askedAt을 넘기지 않으면 원래 자리에 둔다. */
  save({ id, title, waiting, askedAt }: Omit<PastThread, "askedAt"> & { askedAt?: number }) {
    const threads = pastThreads.list();
    const previous = threads.find((t) => t.id === id);
    const thread = { id, title, waiting, askedAt: askedAt ?? previous?.askedAt ?? Date.now() };
    write([thread, ...threads.filter((t) => t.id !== id)]);
  },

  /** 방금 질문한 대화를 맨 위에 둔다 */
  saveAsked(thread: Omit<PastThread, "askedAt">) {
    pastThreads.save({ ...thread, askedAt: Date.now() });
  },

  remove(id: string) {
    write(pastThreads.list().filter((t) => t.id !== id));
  },
};

function write(threads: PastThread[]) {
  const recent = threads.toSorted((a, b) => b.askedAt - a.askedAt).slice(0, MAX_PAST_THREADS);
  attempt(() => localStorage.setItem(KEY, JSON.stringify(recent)));
}

function isPastThread(value: unknown): value is PastThread {
  if (typeof value !== "object" || value === null) return false;
  const { id, title, askedAt, waiting } = value as Record<string, unknown>;
  return typeof id === "string" && typeof title === "string" && Number.isFinite(askedAt) && typeof waiting === "boolean";
}
