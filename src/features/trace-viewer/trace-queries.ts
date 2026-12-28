import { queryOptions } from "@tanstack/react-query";
import type { TraceDetail, TracePage, TraceSummary } from "@/server/tracing/queries";
import type { RunStatus } from "@/shared/labels";
import { toSearch, type TraceFilter } from "@/shared/trace-filter";

/** JSON으로 오면서 문자열이 된 날짜 */
type Json<T> = { [K in keyof T]: T[K] extends Date ? string : T[K] extends Date | null ? string | null : T[K] };
type PageJson = Omit<TracePage, "traces"> & { traces: Json<TraceSummary>[] };
type DetailJson = Omit<Json<TraceDetail>, "spans"> & { spans: Json<TraceDetail["spans"][number]>[] };

const toTimes = (row: { startedAt: string; endedAt: string | null }) => ({
  startedAt: new Date(row.startedAt),
  endedAt: row.endedAt === null ? null : new Date(row.endedAt),
});

export function parsePage(page: PageJson): TracePage {
  return { ...page, traces: page.traces.map((row) => ({ ...row, ...toTimes(row) })) };
}

export function parseDetail(row: DetailJson): TraceDetail {
  return {
    ...row,
    ...toTimes(row),
    loadedAt: new Date(row.loadedAt),
    spans: row.spans.map((span) => ({ ...span, ...toTimes(span) })),
  };
}

/** 다시 조회할 간격(ms). false면 다시 조회하지 않는다. 탭이 가려져 있으면 어차피 멈춘다. */
export function detailInterval(status: RunStatus | undefined) {
  if (status === "running") return 1000;
  // 되물은 질문의 답은 다른 탭에서 하므로 느리게라도 확인한다
  if (status === "waiting") return 3000;
  return false;
}

export function listInterval(statuses: RunStatus[]) {
  // 실행 중인 것이 없어도 새 질문이 들어올 수 있다
  return statuses.includes("running") ? 1000 : 5000;
}

async function getJson(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} 조회 실패 (${response.status})`);
  return response.json();
}

export const traceListQuery = (filter: TraceFilter) => {
  const search = toSearch(filter);
  return queryOptions({
    queryKey: ["traces", "list", search],
    queryFn: async () => parsePage(await getJson(`/api/traces${search}`)),
    refetchInterval: (query) => listInterval(query.state.data?.traces.map((t) => t.status) ?? []),
  });
};

export const traceDetailQuery = (id: string) =>
  queryOptions({
    queryKey: ["traces", "detail", id],
    queryFn: async () => parseDetail(await getJson(`/api/traces/${id}`)),
    refetchInterval: (query) => detailInterval(query.state.data?.status),
  });
