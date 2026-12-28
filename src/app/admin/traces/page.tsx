import type { Metadata } from "next";
import { connection } from "next/server";
import { TraceList } from "@/features/trace-viewer/trace-list";
import { listTraces, THREAD_LIST_LIMIT } from "@/server/tracing/queries";

export const metadata: Metadata = { title: "실행 기록 | 훤히" };

export default async function TracesPage() {
  // 빌드할 때의 기록이 굳지 않게 요청마다 읽는다
  await connection();
  const traces = await listTraces();

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">실행 기록</h1>
      <p className="mt-1 mb-6 text-muted-foreground">
        질문을 누르면 답변이 나오기까지 거친 단계를 볼 수 있어요. 최근 대화 {THREAD_LIST_LIMIT}개까지 보여줘요.
      </p>
      <TraceList initialTraces={traces} />
    </>
  );
}
