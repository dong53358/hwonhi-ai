import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { TopBar } from "@/features/app-menu/top-bar";

export default function Home() {
  return (
    <>
      <TopBar />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-start justify-center gap-4 p-6">
        <h1 className="text-4xl font-semibold tracking-tight">훤히</h1>
        <p className="text-lg text-muted-foreground">AI 챗봇이 답을 만드는 과정을 보여줍니다.</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/chat" className={buttonVariants({ size: "lg", className: "h-11 px-5 text-base" })}>
            대화 시작하기
          </Link>
          <Link
            href="/admin/traces"
            className={buttonVariants({ variant: "outline", size: "lg", className: "h-11 px-5 text-base" })}
          >
            실행 기록 보기
          </Link>
        </div>
      </main>
    </>
  );
}
