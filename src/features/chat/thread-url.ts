import { usePathname } from "next/navigation";

const PREFIX = "/chat/";

export const threadUrl = (id: string) => `${PREFIX}${id}`;

/** 주소에 있는 대화. 새 대화이거나 채팅 화면이 아니면 null이다. */
export function useThreadId() {
  const pathname = usePathname();
  return pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length) : null;
}
