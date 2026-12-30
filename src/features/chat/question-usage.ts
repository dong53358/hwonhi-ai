import { useSyncExternalStore } from "react";
import type { QuestionUsage } from "@/shared/chat";
import { loadUsage } from "./api";

/** 처음 불러오기 전까지 undefined이고, 횟수를 제한하지 않는 서버면 null이다 */
type State = QuestionUsage | null | undefined;

let state: State;
let latest = 0;
const listeners = new Set<() => void>();

/** 새 질문을 할 수 없는지. 횟수를 다 썼거나, 질문을 받을 수 없는 지역이다. */
export const isUsedUp = (usage: State) => Boolean(usage && (usage.used >= usage.limit || usage.totalFull || usage.regionBlocked));

/** 오늘 질문한 횟수. 보여주고 버튼을 막는 데만 쓰고, 실제로 막는 일은 서버가 한다. */
export const questionUsage = {
  get: () => state,

  /** 여러 번 불러도 마지막에 부른 결과만 쓴다. 실패하면 앞에 받아 둔 횟수를 그대로 둔다. */
  async refresh() {
    const order = ++latest;
    const usage = await loadUsage().catch(() => undefined);
    if (order !== latest || usage === undefined) return;
    state = usage;
    listeners.forEach((notify) => notify());
  },

  /** 다른 탭에서 한 질문도 세고, 막힌 채로 켜 두어도 자정이 지나면 풀리게 다시 불러온다 */
  watch() {
    const refresh = () => void questionUsage.refresh();
    refresh();
    window.addEventListener("focus", refresh);
    const timer = setInterval(() => {
      if (isUsedUp(state) && !document.hidden) refresh();
    }, 60_000);
    return () => {
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  },
};

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

export const useQuestionUsage = () => useSyncExternalStore(subscribe, questionUsage.get, () => undefined);
