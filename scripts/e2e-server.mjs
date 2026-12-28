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
const env = { ...process.env, DATABASE_URL: url.href, TOOL_DELAY_MS: "100" };

for (const script of ["db:setup", "build"]) {
  const { status } = spawnSync(`npm run ${script}`, { env, stdio: "inherit", shell: true });
  if (status !== 0) process.exit(status ?? 1);
}

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3100"], {
  env,
  stdio: "inherit",
});
server.on("exit", (code) => process.exit(code ?? 1));
