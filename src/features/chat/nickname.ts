import { useSyncExternalStore } from "react";
import { MAX_NICKNAME_LENGTH } from "@/shared/chat";
import { attempt } from "./saved-thread";

const KEY = "hwonhi:nickname";

const listeners = new Set<() => void>();
/** 브라우저가 저장을 막아 두었을 때 쓴다. 새로고침하면 다시 묻지만 상담은 할 수 있다. */
let unsaved: string | null = null;

/** 앞뒤 공백을 뺀 닉네임. 서버가 받지 않는 값이면 null */
export function cleanNickname(value: string) {
  const name = value.trim();
  return name && name.length <= MAX_NICKNAME_LENGTH ? name : null;
}

/** 관리자 화면에 보일 이름표. 확인된 신원이 아니므로 대화를 찾거나 권한을 확인하는 데 쓰지 않는다. */
export const savedNickname = {
  get: () => cleanNickname(attempt(() => localStorage.getItem(KEY)) ?? "") ?? unsaved,

  set(nickname: string) {
    unsaved = nickname;
    attempt(() => localStorage.setItem(KEY, nickname));
    listeners.forEach((notify) => notify());
  },

  /** 다른 탭에서 바꾼 것도 알려준다 */
  subscribe(notify: () => void) {
    listeners.add(notify);
    window.addEventListener("storage", notify);
    return () => {
      listeners.delete(notify);
      window.removeEventListener("storage", notify);
    };
  },
};

/** 아직 정하지 않았으면 null. 서버는 알 수 없으므로, 서버 화면과 맞춰 보는 동안은 undefined다. */
export function useNickname(): string | null | undefined {
  return useSyncExternalStore<string | null | undefined>(savedNickname.subscribe, savedNickname.get, () => undefined);
}

export const suggestNickname = () => `손님 ${1000 + Math.floor(Math.random() * 9000)}`;
