import { z } from "zod";
import { getChat } from "@/server/agent/chat";
import { fail, failWith } from "@/server/chat-response";
import { requireThread } from "@/server/threads";
import { getVisitorId } from "@/server/viewer";

/** 새로고침한 화면이 대화를 다시 불러온다 */
export async function GET(_request: Request, { params }: RouteContext<"/api/chat/[threadId]">) {
  const threadId = z.uuid().safeParse((await params).threadId);
  if (!threadId.success) return fail(400, "요청 형식이 올바르지 않아요.");
  try {
    await requireThread(threadId.data, await getVisitorId());
    return Response.json(await getChat().load(threadId.data));
  } catch (error) {
    return failWith(error, "대화를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  }
}
