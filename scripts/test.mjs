// Windows에서 터미널 경로가 c:\처럼 소문자로 시작하면 vitest가 두 번 로드되어 실패한다.
// 실제 경로(C:\)로 바꿔서 실행한다.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { join } from "node:path";

const root = realpathSync.native(process.cwd());
const vitest = join(root, "node_modules", "vitest", "vitest.mjs");
const { status } = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], {
  cwd: root,
  stdio: "inherit",
});
process.exit(status ?? 1);
