import { afterEach, expect, test, vi } from "vitest";
import { adminToken, isAdminEnabled, isAdminKey, isAdminToken } from "./admin-key";

const KEY = "a".repeat(32);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("키가 맞을 때만 통과하고, 쿠키 값에는 키가 없으며, 키를 바꾸면 전의 쿠키를 쓸 수 없다", () => {
  vi.stubEnv("ADMIN_KEY", KEY);
  expect(isAdminKey(KEY)).toBe(true);
  expect(isAdminKey(`${KEY}a`)).toBe(false);
  expect(isAdminKey("")).toBe(false);
  const token = adminToken()!;
  expect(token).not.toContain(KEY);
  expect(isAdminToken(token)).toBe(true);
  expect(isAdminToken(KEY)).toBe(false);
  expect(isAdminToken(undefined)).toBe(false);

  vi.stubEnv("ADMIN_KEY", "b".repeat(32));
  expect(isAdminToken(token)).toBe(false);
});

test.each(["", "short"])("키가 없거나 짧으면 아무도 통과하지 못한다: %j", (key) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("ADMIN_KEY", key);
  expect(isAdminEnabled()).toBe(false);
  expect(isAdminKey(key)).toBe(false);
  expect(isAdminToken("")).toBe(false);
});
