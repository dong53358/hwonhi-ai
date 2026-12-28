import type { Metadata } from "next";
import { Chat } from "@/features/chat/chat";

export const metadata: Metadata = { title: "채팅 | 훤히" };

/**
 * 채팅 화면은 페이지가 아니라 여기에 둔다. 첫 질문을 보내 주소가 /chat에서 /chat/[threadId]로 바뀌거나
 * 다른 대화로 옮겨도 화면을 새로 만들지 않는다. 어느 대화를 보여줄지는 Chat이 주소에서 읽는다.
 */
export default function ChatLayout({ children }: LayoutProps<"/chat">) {
  return (
    <>
      <Chat />
      {children}
    </>
  );
}
