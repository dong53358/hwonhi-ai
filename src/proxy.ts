import { type NextRequest, NextResponse } from "next/server";
import { cookieOptions, isVisitorId, VISITOR_COOKIE } from "@/server/visitor-cookie";

/**
 * 처음 온 브라우저에 방문자 ID를 준다. 권한은 여기서 확인하지 않고, 대화와 기록을 읽는 곳에서 확인한다.
 * 첫 답변과 함께 주면 답변을 기다리다 새로고침했을 때 자기 대화를 잃으므로, 화면을 열 때 미리 준다.
 */
export function proxy(request: NextRequest) {
  if (isVisitorId(request.cookies.get(VISITOR_COOKIE)?.value)) return NextResponse.next();
  const id = crypto.randomUUID();
  // 이번 요청을 처리하는 코드도 같은 ID를 읽게 한다
  request.cookies.set(VISITOR_COOKIE, id);
  const response = NextResponse.next({ request: { headers: new Headers(request.headers) } });
  // 브라우저가 허용하는 가장 긴 기간
  response.cookies.set(VISITOR_COOKIE, id, cookieOptions(400));
  return response;
}

// 아이콘과 미리보기 그림만 가져가는 요청에는 방문자 ID를 주지 않는다
export const config = { matcher: "/((?!_next/|favicon.ico|icon.svg|apple-icon.png|opengraph-image.png).*)" };
