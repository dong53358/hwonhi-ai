import { z } from "zod";
import { getSupport } from "@/server/agent/support";
import { respondToChat } from "@/server/chat-response";

const Body = z.object({ threadId: z.uuid(), approved: z.boolean() });

export async function POST(request: Request) {
  return respondToChat(request, Body, ({ threadId, approved }) => getSupport().decide(threadId, approved));
}
