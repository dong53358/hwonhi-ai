import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL이 없습니다. .env.example을 .env로 복사하세요.");
  }
  // 쉬는 연결을 일찍 닫는다. Vercel은 이 시간만큼 함수를 더 켜 두므로 길면 무료 사용량이 준다.
  const pool = new Pool({ connectionString, idleTimeoutMillis: 5000 });
  // Vercel이 함수를 멈추기 전에 쉬는 연결을 닫게 한다. 다른 곳에서는 아무 일도 하지 않는다.
  attachDatabasePool(pool);
  // 처리하지 않으면 DB가 재시작될 때 서버가 함께 종료된다
  pool.on("error", (error) => console.error("DB 연결이 끊겼습니다.", error.message));
  return pool;
}

// 개발 중 코드가 다시 로드될 때마다 연결이 늘어나지 않게 하나만 유지한다
const globalForDb = globalThis as typeof globalThis & { dbPool?: Pool };

export function getPool() {
  return (globalForDb.dbPool ??= createPool());
}

export function getDb() {
  return drizzle(getPool(), { schema });
}
