export const STATUS_FILTERS = { waiting: "승인 대기", error: "실패", canceled: "취소됨" } as const;
export type StatusFilter = keyof typeof STATUS_FILTERS;

/** 실행 목록의 검색 조건. 주소에 그대로 담겨 새로고침하거나 뒤로 와도 유지된다. */
export type TraceFilter = {
  /** 질문이나 답변에 들어 있는 말 */
  q: string;
  status: StatusFilter | null;
  /** 질문한 때의 범위. 한국 시각이고 형식은 2026-12-28T09:30. to는 그 1분을 포함한다. */
  from: string | null;
  to: string | null;
  page: number;
};

export const MAX_SEARCH_LENGTH = 100;
export const NO_FILTER: TraceFilter = { q: "", status: null, from: null, to: null, page: 1 };

/** 한국 시각을 실제 시각으로 바꾼다 */
export const parseKoreanTime = (value: string) => new Date(`${value}:00+09:00`);

/** 주소에는 아무 값이나 올 수 있으므로 모르는 값은 버린다 */
export function parseFilter(params: Record<string, string | string[] | undefined>): TraceFilter {
  const get = (key: string) => [params[key]].flat()[0] ?? "";
  const status = get("status");
  const time = (value: string) =>
    /^[12]\d{3}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) && !Number.isNaN(parseKoreanTime(value).getTime()) ? value : null;
  return {
    // Postgres는 글자에 NUL이 있으면 에러를 낸다
    q: get("q").replaceAll("\0", "").trim().slice(0, MAX_SEARCH_LENGTH),
    status: Object.hasOwn(STATUS_FILTERS, status) ? (status as StatusFilter) : null,
    from: time(get("from")),
    to: time(get("to")),
    page: /^[1-9]\d{0,5}$/.test(get("page")) ? Number(get("page")) : 1,
  };
}

/** 주소에 붙일 검색 조건. 조건이 없으면 빈 문자열이다. */
export function toSearch({ q, status, from, to, page }: TraceFilter): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (page > 1) params.set("page", String(page));
  return params.size ? `?${params}` : "";
}

export const isFiltered = (filter: TraceFilter) => toSearch({ ...filter, page: 1 }) !== "";
