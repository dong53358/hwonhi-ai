// Playwright 테스트용 서버. 개발 기록과 섞이지 않게 전용 DB를 매번 새로 만들어 쓴다.
import { spawn, spawnSync } from "node:child_process";
import pg from "pg";

const DB_NAME = "hwonhi_e2e";

if (!process.env.DATABASE_URL) process.loadEnvFile();
const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
await admin.query(`CREATE DATABASE ${DB_NAME}`);
await admin.end();

const url = new URL(process.env.DATABASE_URL);
url.pathname = `/${DB_NAME}`;
// 이미 있는 환경 변수는 .env보다 우선한다
const env = { ...process.env, DATABASE_URL: url.href, FAKE_AI: "1" };

for (const script of ["db:setup", "build"]) {
  const { status } = spawnSync(`npm run ${script}`, { env, stdio: "inherit", shell: true });
  if (status !== 0) process.exit(status ?? 1);
}

// 배포한 곳처럼 요청마다 다른 서버가 받는 상황은 two-servers.spec.ts가 두 번째 서버로 확인한다
for (const port of ["3100", "3101"]) {
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port], { env, stdio: "inherit" });
  server.on("exit", (code) => process.exit(code ?? 1));
}
