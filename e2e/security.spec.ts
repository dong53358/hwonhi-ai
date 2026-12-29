import { expect, test } from "@playwright/test";

test("모든 응답에 보안 헤더가 있고, 마이크는 이 사이트에서만 쓸 수 있다", async ({ page }) => {
  for (const path of ["/chat", "/traces", "/api/threads"]) {
    const headers = (await page.request.get(path)).headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toContain("microphone=(self)");
  }
});

test("받지 않은 질문은 횟수에도 대화 목록에도 남지 않는다", async ({ page }) => {
  await page.goto("/chat");
  const before = await (await page.request.get("/api/usage")).json();
  const rejected = await page.request.post("/api/chat", {
    data: { threadId: crypto.randomUUID(), question: "없는 시점", rewind: { checkpointId: crypto.randomUUID() } },
  });
  expect(rejected.status()).toBe(409);
  expect(await (await page.request.get("/api/threads")).json()).toEqual([]);
  expect(await (await page.request.get("/api/usage")).json()).toEqual(before);
});
