import { z } from "zod";

/** src/proxy.ts가 처음 온 브라우저에 준다. 이 값을 아는 사람이 곧 주인이므로 응답이나 기록에 내보내지 않는다. */
export const VISITOR_COOKIE = "hwonhi_visitor";

export const isVisitorId = (value: string | undefined): value is string => z.uuid().safeParse(value).success;

/** 화면의 스크립트가 읽을 수 없고, 다른 사이트가 보낸 POST에는 붙지 않는 쿠키 */
export const cookieOptions = (days: number) =>
  ({
    httpOnly: true,
    sameSite: "lax",
    // 개발 서버는 http라서 휴대폰 같은 다른 기기로 열면 secure 쿠키가 저장되지 않는다
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: days * 24 * 60 * 60,
  }) as const;
