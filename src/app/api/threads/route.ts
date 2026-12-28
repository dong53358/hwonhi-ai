import { failWith } from "@/server/chat-response";
import { listThreads } from "@/server/threads";
import { getVisitorId } from "@/server/viewer";

/** 왼쪽 메뉴의 지난 대화 */
export async function GET() {
  try {
    return Response.json(await listThreads(await getVisitorId()));
  } catch (error) {
    return failWith(error, "지난 대화를 불러오지 못했어요.");
  }
}
