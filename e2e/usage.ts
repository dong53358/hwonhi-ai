import pg from "pg";

/** 테스트 전용 DB(scripts/e2e-server.mjs)의 주소 */
export function testDatabaseUrl() {
  if (!process.env.DATABASE_URL) process.loadEnvFile();
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = "/hwonhi_e2e";
  return url.href;
}

/** 오늘 질문한 횟수를 바꾼다 */
async function query(sql: string, values: unknown[] = []) {
  const client = new pg.Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  try {
    await client.query(sql, values);
  } finally {
    await client.end();
  }
}

export const clearUsage = () => query("DELETE FROM question_usage");

/** 다른 방문자가 사이트 전체 한도를 다 쓴 것처럼 만든다. 테스트 서버의 전체 한도는 1,000번이다. */
export const fillTotal = () =>
  query("INSERT INTO question_usage (day, visitor_id, count) VALUES ((now() AT TIME ZONE 'Asia/Seoul')::date, $1, 1000)", [crypto.randomUUID()]);
