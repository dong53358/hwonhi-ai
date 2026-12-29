import { z } from "zod";
import { getChat } from "@/server/agent/chat";
import { fail, failWith } from "@/server/chat-response";
import { requireThread } from "@/server/threads";
import { getVisitorId } from "@/server/viewer";

const Body = z.object({ threadId: z.uuid() });

/** 처리 중인 질문을 중단한다. 연결을 끊는 것만으로는 새로고침과 구분할 수 없어 따로 요청받는다. */
export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "요청 형식이 올바르지 않아요.");
  try {
    await requireThread(body.data.threadId, await getVisitorId());
    return Response.json({ stopped: await getChat().stop(body.data.threadId) });
  } catch (error) {
    return failWith(error, "중단하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  }
}
