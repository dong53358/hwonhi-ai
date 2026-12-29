import { beforeEach, expect, test, vi } from "vitest";
import { MAX_NICKNAME_LENGTH } from "@/shared/chat";

let saved: string | null;
let nickname: typeof import("./nickname");

beforeEach(async () => {
  saved = null;
  vi.stubGlobal("localStorage", {
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value;
    },
  });
  // 저장이 막혔을 때 메모리에 둔 값이 다음 테스트로 넘어가지 않게 새로 불러온다
  vi.resetModules();
  nickname = await import("./nickname");
});

test("정한 적이 없으면 하나 지어 저장하고, 새로고침해도 그대로 쓴다", async () => {
  vi.stubGlobal("window", new EventTarget());
  const suggested = nickname.savedNickname.get();
  expect(suggested).toMatch(/^손님 \d{4}$/);
  expect(nickname.savedNickname.get()).toBe(suggested);
  nickname.savedNickname.subscribe(() => {});
  expect(saved).toBe(suggested);
  vi.resetModules();
  expect((await import("./nickname")).savedNickname.get()).toBe(suggested);
});

test("이미 정한 닉네임은 바꾸지 않는다", () => {
  vi.stubGlobal("window", new EventTarget());
  saved = "민수";
  nickname.savedNickname.subscribe(() => {});
  expect(saved).toBe("민수");
  expect(nickname.savedNickname.get()).toBe("민수");
});

test("바꾸면 저장한다", () => {
  nickname.savedNickname.set("민수");
  expect(saved).toBe("민수");
  expect(nickname.savedNickname.get()).toBe("민수");
});

test("다른 탭에서 바꾼 닉네임을 따른다", () => {
  nickname.savedNickname.set("민수");
  saved = "철수";
  expect(nickname.savedNickname.get()).toBe("철수");
});

test.each(["", "   ", "가".repeat(MAX_NICKNAME_LENGTH + 1)])("서버가 받지 않을 값(%j)이 저장되어 있으면 새로 짓는다", (value) => {
  saved = value;
  expect(nickname.savedNickname.get()).toMatch(/^손님 \d{4}$/);
});

test("앞뒤 공백을 빼고, 가장 긴 닉네임까지 받는다", () => {
  expect(nickname.cleanNickname("  민수 ")).toBe("민수");
  const longest = "가".repeat(MAX_NICKNAME_LENGTH);
  expect(nickname.cleanNickname(longest)).toBe(longest);
});

test("브라우저가 저장을 막아도 이 화면에서는 쓸 수 있다", () => {
  vi.stubGlobal("localStorage", undefined);
  expect(nickname.savedNickname.get()).toBe(nickname.savedNickname.get());
  nickname.savedNickname.set("민수");
  expect(nickname.savedNickname.get()).toBe("민수");
});

test("지은 이름은 그대로 쓸 수 있다", () => {
  const suggested = nickname.suggestNickname();
  expect(suggested).toMatch(/^손님 \d{4}$/);
  expect(nickname.cleanNickname(suggested)).toBe(suggested);
});
