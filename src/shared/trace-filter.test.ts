import { expect, test } from "vitest";
import { isFiltered, NO_FILTER, parseFilter, parseKoreanTime, toSearch } from "./trace-filter";

const parseSearch = (search: string) => parseFilter(Object.fromEntries(new URLSearchParams(search)));

test("주소에 담았다가 읽어도 조건이 같다", () => {
  const filter = { q: "1002 & 환불", status: "error", from: "2026-12-28T09:00", to: "2026-12-28T18:30", page: 3 } as const;
  expect(parseSearch(toSearch(filter))).toEqual(filter);
  expect(toSearch(NO_FILTER)).toBe("");
  expect(parseSearch("")).toEqual(NO_FILTER);
});

test("알 수 없는 값은 버린다", () => {
  expect(parseSearch("?status=constructor&from=0000-01-01T00:00&to=2026-13-01T00:00&page=-1&q=%00")).toEqual(NO_FILTER);
  expect(parseFilter({ q: ["하나", "둘"] }).q).toBe("하나");
});

test("페이지만 넘긴 것은 검색이 아니다", () => {
  expect(isFiltered({ ...NO_FILTER, page: 2 })).toBe(false);
  expect(isFiltered({ ...NO_FILTER, status: "waiting" })).toBe(true);
});

test("시간은 한국 시각으로 읽는다", () => {
  expect(parseKoreanTime("2026-12-28T09:00").toISOString()).toBe("2026-12-28T00:00:00.000Z");
});
