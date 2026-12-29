import { newConflict, type ThreadLock } from "./thread-lock";

/** DB 없이 대화의 동작만 확인하는 테스트용. 중단을 바로 알려 어디서 멈췄는지 정확히 확인할 수 있다. */
export function createMemoryThreadLock(): ThreadLock {
  const running = new Map<string, { done: Promise<unknown>; controller: AbortController }>();
  return {
    async run(threadId, work) {
      if (running.has(threadId)) throw newConflict();
      const controller = new AbortController();
      const done = work(controller.signal);
      running.set(threadId, { done, controller });
      try {
        return await done;
      } finally {
        running.delete(threadId);
      }
    },
    async stop(threadId) {
      running.get(threadId)?.controller.abort();
      return running.has(threadId);
    },
    async waitForEnd(threadId) {
      await running.get(threadId)?.done.catch(() => {});
    },
  };
}
