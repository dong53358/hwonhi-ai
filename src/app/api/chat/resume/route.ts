import { z } from "zod";
import { getChat } from "@/server/agent/chat";
import { respondToChat } from "@/server/chat-response";
import { requireAllowedRegion } from "@/server/region";
import { requireThread, saveWaiting } from "@/server/threads";
import { getVisitorId } from "@/server/viewer";
import { MAX_QUESTION_LENGTH } from "@/shared/chat";

const Body = z.object({ threadId: z.uuid(), choice: z.string().trim().min(1).max(MAX_QUESTION_LENGTH) });

export async function POST(request: Request) {
  return respondToChat(request, Body, async ({ threadId, choice }, listeners) => {
    requireAllowedRegion(request);
    await requireThread(threadId, await getVisitorId());
    const result = await getChat().choose(threadId, choice, listeners);
    // 실패하면 다시 고를 수 있으므로 응답 대기로 둔다
    await saveWaiting(threadId, result.status === "waiting");
    return result;
  });
}
