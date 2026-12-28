import { z } from "zod";
import { getChat } from "@/server/agent/chat";
import { respondToChat } from "@/server/chat-response";
import { MAX_NICKNAME_LENGTH, MAX_QUESTION_LENGTH } from "@/shared/chat";

const Body = z.object({
  threadId: z.uuid(),
  question: z.string().trim().min(1).max(MAX_QUESTION_LENGTH),
  nickname: z.string().trim().min(1).max(MAX_NICKNAME_LENGTH).optional(),
  rewind: z.object({ checkpointId: z.uuid().nullable() }).optional(),
});

export async function POST(request: Request) {
  return respondToChat(request, Body, ({ threadId, question, nickname, rewind }, listeners) =>
    getChat().ask(threadId, question, { nickname, rewind, ...listeners }),
  );
}
