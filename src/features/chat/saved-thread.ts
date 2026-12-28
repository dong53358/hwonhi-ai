import { useSyncExternalStore } from "react";

const KEY = "hwonhi:threadId";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/**
 * 새로고침해도 이어서 볼 대화방. 탭마다 다른 대화를 하도록 sessionStorage에 둔다.
 * 브라우저가 저장을 막아 두었으면 에러가 나는데, 그때는 저장하지 않고 대화만 한다.
 */
export const savedThread = {
  get: () => attempt(() => sessionStorage.getItem(KEY)),
  set(id: string) {
    attempt(() => sessionStorage.setItem(KEY, id));
    notify();
  },
  clear() {
    attempt(() => sessionStorage.removeItem(KEY));
    notify();
  },
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useSavedThread = () => useSyncExternalStore(subscribe, savedThread.get, () => null);

export function attempt<T>(access: () => T): T | null {
  try {
    return access();
  } catch {
    return null;
  }
}
