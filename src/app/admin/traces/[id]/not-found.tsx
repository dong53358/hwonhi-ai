import Link from "next/link";

export default function TraceNotFound() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">실행 기록을 찾을 수 없어요</h1>
      <p className="mt-2 text-muted-foreground">주소가 잘못되었거나, 삭제되었거나, 다른 사람의 기록이에요.</p>
      <Link href="/admin/traces" className="mt-4 inline-block text-primary underline underline-offset-4">
        실행 기록 목록으로
      </Link>
    </>
  );
}
