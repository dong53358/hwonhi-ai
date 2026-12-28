import { z } from "zod";
import { getSupport } from "@/server/agent/support";
import { fail } from "@/server/chat-response";

/** 새로고침한 화면이 대화를 다시 불러온다. 없는 대화방이면 빈 대화를 돌려준다. */
export async function GET(_request: Request, { params }: RouteContext<"/api/chat/[threadId]">) {
  const threadId = z.uuid().safeParse((await params).threadId);
  if (!threadId.success) return fail(400, "요청 형식이 올바르지 않아요.");
  try {
    return Response.json(await getSupport().load(threadId.data));
  } catch (error) {
    console.error("대화를 불러오지 못했습니다.", error);
    return fail(500, "대화를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  }
}
