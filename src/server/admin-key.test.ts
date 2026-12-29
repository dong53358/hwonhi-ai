import { scryptSync } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { adminToken, isAdminEnabled, isAdminKey, isAdminToken } from "./admin-key";

// 실제로 계산하면서 몇 번 불렀는지만 센다
vi.mock("node:crypto", async (importOriginal) => {
  const crypto = await importOriginal<typeof import("node:crypto")>();
  return { ...crypto, scryptSync: vi.fn(crypto.scryptSync) };
});

const KEY = "abc-123!@_*x"; // 가장 짧은 12자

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

  vi.stubEnv("ADMIN_KEY", "b".repeat(12));
  expect(isAdminToken(token)).toBe(false);
});

test("쿠키 값은 키가 바뀔 때만 다시 계산하고, 쿠키가 없으면 계산하지 않는다", () => {
  const scrypt = vi.mocked(scryptSync);
  scrypt.mockClear();
  vi.stubEnv("ADMIN_KEY", "cache-test-1!");
  isAdminToken(undefined);
  expect(scrypt).toHaveBeenCalledTimes(0);
  const token = adminToken()!;
  isAdminToken(token);
  isAdminToken("틀린 쿠키");
  expect(scrypt).toHaveBeenCalledTimes(1);

  vi.stubEnv("ADMIN_KEY", "cache-test-2!");
  expect(adminToken()).not.toBe(token);
  expect(scrypt).toHaveBeenCalledTimes(2);
});

test.each(["", "a".repeat(11)])("키가 없거나 짧으면 아무도 통과하지 못한다: %j", (key) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("ADMIN_KEY", key);
  expect(isAdminEnabled()).toBe(false);
  expect(isAdminKey(key)).toBe(false);
  expect(isAdminToken("")).toBe(false);
});
