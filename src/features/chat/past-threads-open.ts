import { useSyncExternalStore } from "react";
import { attempt } from "./saved-thread";

const KEY = "hwonhi:pastThreadsOpen";

const listeners = new Set<() => void>();
/** 브라우저가 저장을 막아 두었을 때 쓴다 */
let unsaved = true;

function isOpen() {
  const saved = attempt(() => localStorage.getItem(KEY));
  return saved === null ? unsaved : saved === "true";
}

export function togglePastThreads() {
  const next = !isOpen();
  unsaved = next;
  attempt(() => localStorage.setItem(KEY, String(next)));
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

/** 왼쪽 메뉴의 지난 대화를 펼쳤는지. 접은 적이 없으면 펼친다. */
export const usePastThreadsOpen = () => useSyncExternalStore(subscribe, isOpen, () => true);
