import { useSyncExternalStore } from "react";
import { MAX_NICKNAME_LENGTH } from "@/shared/chat";
import { attempt } from "./attempt";

const KEY = "hwonhi:nickname";

const listeners = new Set<() => void>();
/** 아직 저장하지 않은 닉네임. 브라우저가 저장을 막으면 이것을 쓰고, 새로고침할 때마다 새로 짓는다. */
let unsaved: string | null = null;

/** 앞뒤 공백을 뺀 닉네임. 서버가 받지 않는 값이면 null */
export function cleanNickname(value: string) {
  const name = value.trim();
  return name && name.length <= MAX_NICKNAME_LENGTH ? name : null;
}

const stored = () => cleanNickname(attempt(() => localStorage.getItem(KEY)) ?? "");

/** 관리자 화면에 보일 이름표. 확인된 신원이 아니므로 대화를 찾거나 권한을 확인하는 데 쓰지 않는다. */
export const savedNickname = {
  /** 정한 적이 없으면 묻지 않고 하나 짓는다 */
  get: () => stored() ?? (unsaved ??= suggestNickname()),

  set(nickname: string) {
    unsaved = nickname;
    attempt(() => localStorage.setItem(KEY, nickname));
    listeners.forEach((notify) => notify());
  },

  /** 다른 탭에서 바꾼 것도 알려준다 */
  subscribe(notify: () => void) {
    // 지은 이름을 새로고침한 뒤에도 쓰게 남긴다. get은 화면을 그리는 중에 불려서 여기서 저장한다
    if (!stored()) attempt(() => localStorage.setItem(KEY, savedNickname.get()));
    listeners.add(notify);
    window.addEventListener("storage", notify);
    return () => {
      listeners.delete(notify);
      window.removeEventListener("storage", notify);
    };
  },
};

/** 서버는 알 수 없으므로, 서버 화면과 맞춰 보는 동안은 undefined다 */
export function useNickname(): string | undefined {
  return useSyncExternalStore<string | undefined>(savedNickname.subscribe, savedNickname.get, () => undefined);
}

export const suggestNickname = () => `손님 ${1000 + Math.floor(Math.random() * 9000)}`;
