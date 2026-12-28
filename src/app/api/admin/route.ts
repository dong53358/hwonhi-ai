import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminToken, isAdminKey } from "@/server/admin-key";
import { cookieOptions } from "@/server/visitor-cookie";

// 호스트를 빼면 프록시 뒤에서도 지금 보던 주소로 돌아간다
const redirect = (location: string) => new Response(null, { status: 303, headers: { Location: location } });

/**
 * 키가 맞으면 전체 보기를 켜고, 키 없이 보내면 끈다.
 * 일반 폼으로 받아 화면을 새로 연다. 그래야 브라우저가 받아 둔 목록이 권한이 바뀐 뒤에 남지 않는다.
 */
export async function POST(request: Request) {
  const key = (await request.formData().catch(() => null))?.get("key") ?? null;
  const store = await cookies();
  if (key === null) {
    store.delete(ADMIN_COOKIE);
    return redirect("/admin/traces");
  }
  if (typeof key !== "string" || !isAdminKey(key.trim())) return redirect("/admin/unlock?failed=1");
  store.set(ADMIN_COOKIE, adminToken()!, cookieOptions(30));
  return redirect("/admin/traces");
}
