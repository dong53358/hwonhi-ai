import type { Metadata } from "next";
import { FilterBar } from "@/features/trace-viewer/filter-bar";
import { TraceList } from "@/features/trace-viewer/trace-list";
import { listTraces } from "@/server/tracing/queries";
import { parseFilter, toSearch } from "@/shared/trace-filter";

export const metadata: Metadata = { title: "실행 기록 | 훤히" };

export default async function TracesPage({ searchParams }: PageProps<"/admin/traces">) {
  const filter = parseFilter(await searchParams);
  const page = await listTraces(filter);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">실행 기록</h1>
      <p className="mt-1 mb-6 text-muted-foreground">질문을 누르면 답변이 나오기까지 거친 단계를 볼 수 있어요.</p>
      <FilterBar key={toSearch(filter)} filter={filter} />
      <TraceList initialPage={page} filter={filter} />
    </>
  );
}
