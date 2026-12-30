import { expect, test } from "vitest";
import { isRegionBlocked } from "./region";

const from = (country?: string) => new Request("http://localhost", { headers: country ? { "x-vercel-ip-country": country } : {} });

test.each(["DE", "NO", "GB", "CH", "RE"])("유료로만 제공할 수 있는 지역은 막는다: %s", (country) => {
  expect(isRegionBlocked(from(country))).toBe(true);
});

test.each(["KR", "US", undefined])("그 밖의 지역과 나라를 모르는 요청은 막지 않는다: %s", (country) => {
  expect(isRegionBlocked(from(country))).toBe(false);
});
