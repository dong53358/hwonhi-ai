import type { Metadata } from "next";
import { Chat } from "@/features/chat/chat";

export const metadata: Metadata = { title: "채팅 | 훤히" };

export default function ChatPage() {
  return <Chat />;
}
