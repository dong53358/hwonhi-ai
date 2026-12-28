import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TraceDetail } from "@/features/trace-viewer/trace-detail";
import { getTrace } from "@/server/tracing/queries";
import { getViewer } from "@/server/viewer";
import { parseFilter, toSearch } from "@/shared/trace-filter";

export const metadata: Metadata = { title: "실행 상세 | 훤히" };

export default async function TracePage({ params, searchParams }: PageProps<"/admin/traces/[id]">) {
  const { id } = await params;
  const trace = await getTrace(await getViewer(), id);
  if (!trace) notFound();
  // 목록에서 쓰던 검색 조건. 아는 조건만 남기고 다시 만든다.
  const list = String((await searchParams).list ?? "");
  const search = toSearch(parseFilter(Object.fromEntries(new URLSearchParams(list))));

  return (
    <>
      <Link href={`/admin/traces${search}`} className="mb-4 inline-block py-1 text-sm text-muted-foreground hover:underline">
        ← 실행 기록
      </Link>
      <TraceDetail key={trace.id} initialTrace={trace} linkSuffix={search && `?list=${encodeURIComponent(search)}`} />
    </>
  );
}
