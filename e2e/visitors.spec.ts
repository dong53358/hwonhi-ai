import { type Browser, expect, type Page, test } from "@playwright/test";
import { ADMIN_KEY } from "./admin-key";
import { ask } from "./ask";

const log = (page: Page) => page.getByRole("log");
const NOT_FOUND = { error: "대화를 찾을 수 없어요. 새 대화를 시작해 주세요." };

/** 쿠키를 나눠 쓰지 않는 다른 브라우저 */
async function openBrowser(browser: Browser) {
  return (await browser.newContext()).newPage();
}

const threadIdOf = (page: Page) => page.evaluate(() => sessionStorage.getItem("hwonhi:threadId")!);

/** 질문하고 답을 받은 뒤, 대화방 ID와 실행 기록의 주소를 돌려준다 */
async function talk(page: Page, question: string) {
  await page.goto("/chat");
  await ask(page, question);
  await expect(log(page)).toContainText(`‘${question}’에 대한 답`);
  const href = await page.getByRole("link", { name: /실행 과정 보기/ }).getAttribute("href");
  return { threadId: await threadIdOf(page), href: href! };
}

test("두 브라우저는 서로의 대화를 목록에서 볼 수 없고, 주소나 대화방 ID를 알아도 열 수 없다", async ({ browser }) => {
  const [a, b] = [await openBrowser(browser), await openBrowser(browser)];
  const mine = await talk(a, "에이의 비밀 질문");
  const other = await talk(b, "비의 비밀 질문");

  for (const [page, own, theirs] of [[a, "에이의", "비의"], [b, "비의", "에이의"]] as const) {
    await page.goto("/admin/traces");
    await expect(page.getByRole("link", { name: new RegExp(`${own} 비밀 질문`) })).toHaveCount(1);
    await expect(page.getByRole("main")).not.toContainText(`${theirs} 비밀 질문`);
    const listed = await (await page.request.get("/api/traces")).text();
    expect(listed).toContain(`${own} 비밀 질문`);
    expect(listed).not.toContain(`${theirs} 비밀 질문`);
    expect(await (await page.request.get(`/api/traces?q=${encodeURIComponent(theirs)}`)).json()).toMatchObject({ threadCount: 0, traces: [] });
  }

  // 실행 기록의 주소를 알아도 열리지 않는다
  await b.goto(mine.href);
  await expect(b.getByRole("heading", { level: 1 })).toHaveText("실행 기록을 찾을 수 없어요");
  await expect(b.locator("body")).not.toContainText("에이의");
  expect((await b.request.get(mine.href.replace("/admin/traces", "/api/traces"))).status()).toBe(404);
  await a.goto(mine.href);
  await expect(a.getByRole("heading", { level: 1 })).toHaveText("에이의 비밀 질문");

  // 대화방 ID를 알아도 읽거나, 질문하거나, 고치거나, 답하거나, 중단할 수 없다
  const { threadId } = mine;
  const denied = [
    await b.request.get(`/api/chat/${threadId}`),
    await b.request.post("/api/chat", { data: { threadId, question: "끼어들기" } }),
    await b.request.post("/api/chat", { data: { threadId, question: "끼어들기", rewind: { checkpointId: null } } }),
    await b.request.post("/api/chat/resume", { data: { threadId, choice: "끼어들기" } }),
    await b.request.post("/api/chat/stop", { data: { threadId } }),
  ];
  for (const response of denied) {
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual(NOT_FOUND);
  }
  // 없는 대화와 남의 대화를 구분할 수 없다
  const unknown = await b.request.get(`/api/chat/${crypto.randomUUID()}`);
  expect([unknown.status(), await unknown.json()]).toEqual([404, NOT_FOUND]);

  // 화면에 ID를 넣어 열면 빈 대화로 시작하고, 그 뒤의 질문은 새 대화가 된다
  await b.goto("/chat");
  await b.evaluate((id) => sessionStorage.setItem("hwonhi:threadId", id), threadId);
  await b.reload();
  await expect(b.getByRole("heading", { name: "무엇이 궁금하세요?" })).toBeVisible();
  await ask(b, "안녕하세요");
  await expect(log(b)).toContainText("‘안녕하세요’에 대한 답");
  await expect(log(b)).not.toContainText("에이의");
  expect([threadId, other.threadId]).not.toContain(await threadIdOf(b));

  // 주인의 대화는 그대로다
  await a.goto("/chat");
  await expect(log(a)).toContainText("‘에이의 비밀 질문’에 대한 답");
  await expect(log(a)).not.toContainText("끼어들기");
});

test("남이 되물은 질문에 답하거나 실행을 중단하지 못한다", async ({ browser }) => {
  const [a, b] = [await openBrowser(browser), await openBrowser(browser)];
  await a.goto("/chat");
  await ask(a, "노트북 추천해줘");
  const card = a.getByRole("region", { name: "되묻기" });
  await expect(card).toBeVisible();
  const clarifying = await threadIdOf(a);
  expect((await b.request.post("/api/chat/resume", { data: { threadId: clarifying, choice: "게임용" } })).status()).toBe(404);
  await card.getByRole("button", { name: "사무용" }).click();
  await expect(log(a)).toContainText("→ 사무용’에 대한 답");

  await a.getByRole("button", { name: "새 대화" }).click();
  await ask(a, "천천히 답하기");
  await expect(a.getByRole("button", { name: "중단", exact: true })).toBeEnabled();
  expect((await b.request.post("/api/chat/stop", { data: { threadId: await threadIdOf(a) } })).status()).toBe(404);
  await expect(log(a)).toContainText("‘천천히 답하기’에 대한 답이에요.");
  await expect(log(a)).not.toContainText("중단함");
});

test("방문자 쿠키는 스크립트가 읽을 수 없고, 응답에 나오지 않으며, 닉네임이 같아도 권한이 생기지 않는다", async ({ browser }) => {
  const [a, b] = [await openBrowser(browser), await openBrowser(browser)];
  await a.goto("/");
  const cookie = (await a.context().cookies()).find((c) => c.name === "hwonhi_visitor")!;
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  expect(await a.evaluate(() => document.cookie)).toBe("");

  // 두 브라우저 모두 닉네임이 "테스트"다
  const { href } = await talk(a, "쿠키 확인");
  expect((await a.context().cookies()).find((c) => c.name === "hwonhi_visitor")!.value).toBe(cookie.value);
  for (const path of ["/api/traces", href.replace("/admin/traces", "/api/traces")]) {
    expect(await (await a.request.get(path)).text()).not.toContain(cookie.value);
  }
  await b.goto("/admin/traces?q=테스트");
  await expect(b.getByText("조건에 맞는 대화가 없어요.")).toBeVisible();
});

test("비밀 키를 넣으면 모든 기록이 보이고, 끄면 다시 안 보이며, 남의 대화를 이어 가지는 못한다", async ({ browser }) => {
  const [a, admin] = [await openBrowser(browser), await openBrowser(browser)];
  const { threadId, href } = await talk(a, "운영자가 볼 질문");
  const row = admin.getByRole("link", { name: /운영자가 볼 질문/ });

  await admin.goto("/admin/unlock");
  await admin.getByLabel("비밀 키").fill("틀린 키");
  await admin.getByRole("button", { name: "켜기" }).click();
  await expect(admin.getByRole("main").getByRole("alert")).toHaveText("키가 맞지 않아요.");
  await admin.goto("/admin/traces");
  await expect(row).toHaveCount(0);

  await admin.goto("/admin/unlock");
  await admin.getByLabel("비밀 키").fill(ADMIN_KEY);
  await admin.getByRole("button", { name: "켜기" }).click();
  await expect(admin).toHaveURL(/\/admin\/traces$/);
  // 다른 테스트의 기록도 보이므로 검색해서 찾는다
  await admin.goto("/admin/traces?q=운영자가");
  await row.click();
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText("운영자가 볼 질문");
  expect((await admin.request.get(`/api/chat/${threadId}`)).status()).toBe(404);
  expect((await admin.request.post("/api/chat", { data: { threadId, question: "끼어들기" } })).status()).toBe(404);

  await admin.goto("/admin/traces");
  await admin.getByRole("button", { name: "전체 보기 끄기" }).click();
  await expect(admin.getByText("이 브라우저에서 한 대화와 공개 샘플만 보여요.")).toBeVisible();
  await expect(row).toHaveCount(0);
  expect((await admin.request.get(href.replace("/admin/traces", "/api/traces"))).status()).toBe(404);
});
