import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { FilterBar } from "@/features/trace-viewer/filter-bar";
import { TraceList } from "@/features/trace-viewer/trace-list";
import { listTraces } from "@/server/tracing/queries";
import { getViewer } from "@/server/viewer";
import { parseFilter, toSearch } from "@/shared/trace-filter";

export const metadata: Metadata = { title: "실행 기록 | 훤히" };

export default async function TracesPage({ searchParams }: PageProps<"/admin/traces">) {
  const filter = parseFilter(await searchParams);
  const viewer = await getViewer();
  const page = await listTraces(viewer, filter);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">실행 기록</h1>
      <p className="mt-1 text-muted-foreground">질문을 누르면 답변이 나오기까지 거친 단계를 볼 수 있어요.</p>
      {viewer.isAdmin ? (
        <form method="post" action="/api/admin" className="mb-6 flex items-center gap-3 text-muted-foreground">
          모든 방문자의 기록을 보고 있어요.
          <Button type="submit" variant="outline" className="h-9 px-3">
            전체 보기 끄기
          </Button>
        </form>
      ) : (
        <p className="mb-6 text-muted-foreground">이 브라우저에서 한 대화와 공개 샘플만 보여요.</p>
      )}
      <FilterBar key={toSearch(filter)} filter={filter} />
      <TraceList initialPage={page} filter={filter} />
    </>
  );
}
