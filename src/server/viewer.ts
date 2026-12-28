import { cookies } from "next/headers";
import { ADMIN_COOKIE, isAdminToken } from "./admin-key";
import { isVisitorId, VISITOR_COOKIE } from "./visitor-cookie";

/** 실행 기록을 보는 사람 */
export type Viewer = {
  visitorId: string;
  /** 모든 방문자의 기록을 볼 수 있는지. 보기만 하고, 남의 대화를 이어 가지는 못한다. */
  isAdmin: boolean;
};

export async function getVisitorId() {
  const id = (await cookies()).get(VISITOR_COOKIE)?.value;
  if (!isVisitorId(id)) throw new Error("방문자 쿠키가 없습니다. src/proxy.ts의 matcher에서 빠진 주소인지 확인하세요.");
  return id;
}

export async function getViewer(): Promise<Viewer> {
  return { visitorId: await getVisitorId(), isAdmin: isAdminToken((await cookies()).get(ADMIN_COOKIE)?.value) };
}
