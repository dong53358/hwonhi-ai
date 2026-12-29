import Link from "next/link";
import { TopBar } from "@/features/app-menu/top-bar";

export default function NotFound() {
  return (
    <>
      <TopBar />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-start justify-center gap-3 p-6">
        <h1 className="text-2xl font-semibold tracking-tight">페이지를 찾을 수 없어요</h1>
        <Link href="/chat" className="text-primary underline underline-offset-4">
          채팅으로 가기
        </Link>
      </main>
    </>
  );
}
