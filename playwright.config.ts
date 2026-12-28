import { defineConfig, devices } from "@playwright/test";
import { ADMIN_KEY } from "./e2e/admin-key";

const baseURL = "http://localhost:3100";

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  // 모든 테스트가 DB 하나를 함께 쓰므로 차례로 실행한다
  workers: 1,
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    trace: "retain-on-failure",
    // 닉네임을 미리 넣어 처음 확인하는 화면을 건너뛴다. 그 화면은 nickname.spec.ts에서 확인한다.
    storageState: {
      cookies: [],
      origins: [{ origin: baseURL, localStorage: [{ name: "hwonhi:nickname", value: "테스트" }] }],
    },
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: baseURL,
    env: { ADMIN_KEY },
    // 다른 DB를 쓰는 서버에 테스트하지 않도록 항상 새로 띄운다
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
