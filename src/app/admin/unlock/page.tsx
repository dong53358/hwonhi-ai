import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { isAdminEnabled } from "@/server/admin-key";

export const metadata: Metadata = { title: "전체 보기 | 훤히", robots: { index: false } };

/** 어디에서도 링크하지 않는다. 주소를 알아도 키가 없으면 아무것도 볼 수 없다. */
export default async function UnlockPage({ searchParams }: PageProps<"/admin/unlock">) {
  const { failed } = await searchParams;
  if (!isAdminEnabled()) notFound();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">모든 방문자의 기록 보기</h1>
      <p className="mt-1 mb-6 text-muted-foreground">운영자의 비밀 키를 입력하면 이 브라우저에서 30일 동안 볼 수 있어요.</p>
      {/* 키가 주소에 남지 않게 POST로 보낸다 */}
      <form method="post" action="/api/admin" className="flex max-w-md gap-2">
        <input
          type="password"
          name="key"
          required
          aria-label="비밀 키"
          autoComplete="current-password"
          className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <Button type="submit" className="h-11 px-4">
          켜기
        </Button>
      </form>
      {failed !== undefined && (
        <p role="alert" className="mt-3 text-destructive">
          키가 맞지 않아요.
        </p>
      )}
    </>
  );
}
