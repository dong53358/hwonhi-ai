import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "hwonhi_admin";
const MIN_LENGTH = 32;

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

/** 쿠키에 넣을 값. 쿠키가 새어도 키는 알 수 없고, 키를 바꾸면 전에 준 쿠키는 모두 쓸 수 없다. */
export function adminToken() {
  const key = adminKey();
  return key && createHmac("sha256", key).update("hwonhi-admin").digest("hex");
}

export function isAdminToken(value: string | undefined) {
  const token = adminToken();
  return token !== null && value !== undefined && isSame(value, token);
}
