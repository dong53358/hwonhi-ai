/** 브라우저가 저장을 막아 두었으면 localStorage를 읽기만 해도 에러가 난다. 그때는 null로 본다. */
export function attempt<T>(access: () => T): T | null {
  try {
    return access();
  } catch {
    return null;
  }
}
