import { createHash, scryptSync, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "hwonhi_admin";
const MIN_LENGTH = 12;

/** 짧은 키는 추측할 수 있으므로 없는 것으로 본다. 키가 없으면 전체 보기를 쓸 수 없다. */
function adminKey() {
  const key = process.env.ADMIN_KEY;
  if (!key) return null;
  if (key.length >= MIN_LENGTH) return key;
  console.error(`ADMIN_KEY가 ${MIN_LENGTH}자보다 짧아서 쓰지 않습니다.`);
  return null;
}

/** 걸린 시간으로 어디까지 맞았는지 알 수 없게 비교한다. 길이가 달라도 되도록 해시끼리 비교한다. */
function isSame(a: string, b: string) {
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(a), hash(b));
}

export const isAdminEnabled = () => adminKey() !== null;

export function isAdminKey(input: string) {
  const key = adminKey();
  return key !== null && isSame(input, key);
}

let cached: { key: string; token: string } | undefined;

/**
 * 쿠키에 넣을 값. 키를 바꾸면 전에 준 쿠키는 모두 쓸 수 없다.
 * 외울 수 있는 키는 추측하기 쉬우므로, 쿠키가 새어도 하나씩 넣어 보기 어렵게 일부러 느린 scrypt로 만든다.
 * 요청마다 느려지지 않게 키가 바뀔 때만 다시 계산한다.
 */
export function adminToken() {
  const key = adminKey();
  if (key === null) return null;
  if (cached?.key !== key) {
    cached = { key, token: scryptSync(key, "hwonhi-admin", 32, { N: 2 ** 14, r: 8, p: 5 }).toString("hex") };
  }
  return cached.token;
}

export function isAdminToken(value: string | undefined) {
  // 쿠키가 없는 방문자의 요청에서는 계산하지 않는다
  if (value === undefined) return false;
  const token = adminToken();
  return token !== null && isSame(value, token);
}
