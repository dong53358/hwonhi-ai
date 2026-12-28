type Controls = { openThread: (id: string) => void; reset: () => void };

let controls: Controls | null = null;

/**
 * 왼쪽 메뉴에서 채팅 화면을 움직이는 통로. 메뉴는 모든 화면에 있고 채팅은 그중 한 화면이라 props로 이을 수 없다.
 * 채팅 화면이 열려 있지 않으면 null이다.
 */
export const chatControls = {
  get: () => controls,
  connect(next: Controls) {
    controls = next;
    return () => {
      controls = null;
    };
  },
};
