import { failWith } from "@/server/chat-response";
import { isLimited, readUsage } from "@/server/question-usage";
import { getVisitorId } from "@/server/viewer";

/** 이 방문자가 오늘 질문한 횟수. 제한하지 않는 서버에서는 null이다. */
export async function GET() {
  try {
    const visitorId = await getVisitorId();
    return Response.json(isLimited() ? await readUsage(visitorId) : null);
  } catch (error) {
    return failWith(error, "오늘 질문한 횟수를 불러오지 못했어요.");
  }
}
