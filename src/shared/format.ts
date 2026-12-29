/** 1초보다 짧으면 밀리초로, 1분보다 길면 분과 초로 보여준다 */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  // 59.96초가 "60.0초"가 되지 않게 먼저 반올림한다
  const tenths = Math.round(ms / 100);
  if (tenths < 600) return `${(tenths / 10).toFixed(1)}초`;
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return seconds % 60 ? `${minutes}분 ${seconds % 60}초` : `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours}시간 ${minutes % 60}분` : `${hours}시간`;
}

const dateTime = new Intl.DateTimeFormat("en-US", {
  // 실행하는 곳의 시간대와 상관없이 한국 시각으로 보여준다
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function formatDateTime(date: Date): string {
  // 한국어 형식은 서버와 브라우저의 결과가 다를 수 있어 숫자만 받아 직접 조립한다
  const part = Object.fromEntries(dateTime.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${part.month}월 ${part.day}일 ${part.hour}:${part.minute}:${part.second}`;
}

export const formatTokens = (count: number) => count.toLocaleString("ko-KR");

/** 주소에서 사이트 이름만 남긴다 */
export function hostOf(url: string) {
  return URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") : url;
}
