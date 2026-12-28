import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { TraceDetail } from "@/features/trace-viewer/trace-detail";
import { getTrace } from "@/server/tracing/queries";

export const metadata: Metadata = { title: "실행 상세 | 훤히" };

export default async function TracePage({ params }: PageProps<"/admin/traces/[id]">) {
  const { id } = await params;
  // UUID가 아닌 값으로 조회하면 DB 에러가 나므로 먼저 거른다
  const trace = z.uuid().safeParse(id).success ? await getTrace(id) : null;
  if (!trace) notFound();

  return (
    <>
      <Link href="/admin/traces" className="mb-4 inline-block py-1 text-sm text-muted-foreground hover:underline">
        ← 실행 기록
      </Link>
      <TraceDetail trace={trace} />
    </>
  );
}
