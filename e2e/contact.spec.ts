import { expect, test, type Page } from "@playwright/test";

const EMAIL = "dong53358@gmail.com";
const github = (page: Page) => page.getByRole("link", { name: /만든 사람의 GitHub/ });
const email = (page: Page) => page.getByRole("button", { name: "만든 사람의 이메일 주소 복사" });
const popup = (page: Page) => page.getByRole("dialog", { name: "이메일 주소" });

test("왼쪽 메뉴에서 GitHub을 열고, 이메일 아이콘을 누르면 바로 주소가 복사된다", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/chat");
  await expect(github(page)).toHaveAttribute("href", "https://github.com/dong53358");
  await expect(github(page)).toHaveAttribute("target", "_blank");
  // 두 아이콘이 나란하다
  const [left, right] = [(await github(page).boundingBox())!, (await email(page).boundingBox())!];
  expect([left.y, left.height]).toEqual([right.y, right.height]);

  await email(page).click();
  await expect(popup(page).getByRole("status")).toHaveText("이메일 주소를 복사했어요");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(EMAIL);

  // 접어도 두 아이콘이 화면 안에 있다
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "메뉴 접기" }).click();
  await expect(github(page)).toBeInViewport({ ratio: 1 });
  await expect(email(page)).toBeInViewport({ ratio: 1 });
});

test("복사가 막히면 알리고 주소를 보여주며, 좁은 화면의 메뉴에서도 쓸 수 있다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("막힘"));
  });
  await page.goto("/chat");
  await page.getByRole("button", { name: "메뉴 열기" }).click();
  await expect(github(page)).toBeVisible();
  await email(page).click();
  await expect(popup(page).getByRole("status")).toHaveText("복사하지 못했어요. 직접 복사해 주세요");
  await expect(popup(page)).toContainText(EMAIL);
});
