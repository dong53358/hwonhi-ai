import { useSyncExternalStore } from "react";

type Controls = { busy: boolean; openThread: (id: string) => void; reset: () => void };

let controls: Controls | null = null;
const listeners = new Set<() => void>();

/**
 * 왼쪽 메뉴에서 채팅 화면을 움직이는 통로. 메뉴는 모든 화면에 있고 채팅은 그중 한 화면이라 props로 이을 수 없다.
 * 채팅 화면이 열려 있지 않으면 null이다.
 */
export const chatControls = {
  get: () => controls,
  connect(next: Controls) {
    controls = next;
    listeners.forEach((notify) => notify());
    return () => {
      controls = null;
      listeners.forEach((notify) => notify());
    };
  },
};

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** 답을 만드는 동안에는 다른 대화로 옮기지 못하게 한다 */
export const useChatBusy = () => useSyncExternalStore(subscribe, () => controls?.busy ?? false, () => false);
