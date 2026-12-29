import { expect, test, type Page } from "@playwright/test";

const menu = (page: Page) => page.getByRole("navigation", { name: "메뉴", exact: true });
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("사이트 주소를 열면 바로 채팅이 나온다", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByRole("button", { name: /오늘 점심 뭐 먹을까/ })).toBeVisible();
});

test("왼쪽 메뉴로 화면을 오가고, 접은 상태는 새로고침해도 남는다", async ({ page }) => {
  await page.goto("/chat");
  const sidebar = page.getByRole("complementary");
  const width = async () => (await sidebar.boundingBox())!.width;
  expect(await width()).toBeGreaterThan(200);

  const foldButton = page.getByRole("button", { name: "메뉴 접기" });
  const place = await foldButton.boundingBox();
  await foldButton.click();
  await expect.poll(width).toBeLessThan(70);
  // 같은 자리에서 다시 누를 수 있다
  expect(await page.getByRole("button", { name: "메뉴 펼치기" }).boundingBox()).toEqual(place);
  await page.reload();
  expect(await width()).toBeLessThan(70);

  // 접어도 로고의 아이콘은 보이고, 아이콘만 남아도 이름으로 찾아 누를 수 있다
  await expect(sidebar.getByRole("link", { name: "훤히" }).locator("img")).toBeInViewport({ ratio: 1 });
  await menu(page).getByRole("link", { name: "실행 기록" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("실행 기록");
  await expect(menu(page).getByRole("link", { name: "실행 기록" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "메뉴 펼치기" }).click();
  await expect.poll(width).toBeGreaterThan(200);
});

test("좁은 화면에서는 버튼으로 메뉴를 열고, 화면을 고르면 닫힌다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  // 넓은 화면에서 접어 두었어도 여기서는 이름이 보여야 한다
  await page.addInitScript(() => localStorage.setItem("hwonhi:sidebar", "folded"));
  await page.goto("/chat");
  await expect(menu(page)).toHaveCount(0);
  await page.getByRole("button", { name: "메뉴 열기" }).click();
  const link = menu(page).getByRole("link", { name: "실행 기록" });
  expect((await link.getByText("실행 기록").boundingBox())!.width).toBeGreaterThan(40);
  await link.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("실행 기록");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "메뉴 열기" }).click();
  // 메뉴 안의 닉네임도 메뉴 위에 떠서 바꿀 수 있다
  await page.getByRole("button", { name: "닉네임 바꾸기" }).click();
  await page.getByRole("textbox", { name: "닉네임" }).fill("새 이름");
  await page.getByRole("button", { name: "바꾸기", exact: true }).click();
  await expect(page.getByRole("button", { name: "닉네임 바꾸기" })).toContainText("새 이름");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  for (const path of ["/chat", "/traces"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
});

test("밝기는 기기 설정을 따르다가, 버튼을 누르면 그 선택을 기억한다", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/chat");
  const light = await background(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => background(page)).not.toBe(light);
  const dark = await background(page);

  await page.getByRole("button", { name: "밝은 화면으로" }).click();
  expect(await background(page)).toBe(light);
  await page.reload();
  expect(await background(page)).toBe(light);
  await page.getByRole("button", { name: "어두운 화면으로" }).click();
  await page.goto("/traces");
  expect(await background(page)).toBe(dark);
});
