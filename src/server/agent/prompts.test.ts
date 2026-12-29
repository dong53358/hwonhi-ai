import { expect, test } from "vitest";
import type { Turn } from "@/shared/chat";
import { newTurn } from "./conversation";
import { agentMessages, cleanAnswer, describeDocuments, describeToday, dropUnknownCitations, givenUrls } from "./prompts";
import { type ChatStateType, newQuestion } from "./state";

test.each([
  ["월요일", "2026-12-28T03:00:00Z", "2027년 1월 2일 토요일과 2027년 1월 3일 일요일"],
  ["토요일", "2027-01-02T03:00:00Z", "2027년 1월 2일 토요일과 2027년 1월 3일 일요일"],
  ["일요일", "2027-01-03T03:00:00Z", "2027년 1월 2일 토요일과 2027년 1월 3일 일요일"],
  // 세계 표준시로는 아직 일요일이다
  ["한국만 월요일", "2027-01-03T16:00:00Z", "2027년 1월 9일 토요일과 2027년 1월 10일 일요일"],
])("이번 주말의 날짜를 알려준다: %s", (_, now, weekend) => {
  expect(describeToday(new Date(now))).toContain(`이번 주말은 ${weekend}`);
});

test("지금 시각을 한국 시간으로 알려준다", () => {
  expect(describeToday(new Date("2026-12-29T15:05:00Z"))).toContain("지금은 2026년 12월 30일 수요일 오전 12:05(한국 시간)이고");
});

test("없는 문서를 가리키는 번호만 지운다", () => {
  expect(dropUnknownCitations("가 [1]. 나 [3]. 다[1, 9] 라 [2][8]", 2)).toBe("가 [1]. 나. 다[1] 라 [2]");
  expect(dropUnknownCitations("검색하지 않은 답 [1]", 0)).toBe("검색하지 않은 답");
  // 중단해서 잘린 번호
  expect(cleanAnswer("가 [1]. 나 [2, ", 2)).toBe("가 [1]. 나");
  expect(cleanAnswer("가 [", 2)).toBe("가");
});

const turn = (question: string, patch: Partial<Turn> = {}): Turn => ({
  ...newTurn({ question, traceId: "t", before: null }),
  answer: `${question} 답`,
  ...patch,
});
const state = (patch: Partial<ChatStateType> = {}): ChatStateType => ({ ...newQuestion("지금 질문"), history: [turn("지금 질문", { answer: null })], ...patch });

test("앞의 대화는 최근 6개만 넘기고, 되물은 질문의 답도 함께 넘긴다", () => {
  const history = [...Array.from({ length: 8 }, (_, i) => turn(`질문${i}`)), turn("파리", { choice: "지금" }), turn("지금 질문", { answer: null })];
  const messages = agentMessages(state({ history }), true);
  expect(messages.filter((m) => m.type === "human").map((m) => m.text)).toEqual([
    "질문3",
    "질문4",
    "질문5",
    "질문6",
    "질문7",
    "파리 (지금)",
    "지금 질문",
  ]);
});

test("도구를 쓸 수 있는지에 따라 모델에게 다르게 알린다", () => {
  expect(agentMessages(state(), true)[0].text).toContain("도구가 필요한지 먼저 정한다");
  expect(agentMessages(state(), false)[0].text).toContain("이제 도구를 쓸 수 없다");
});

test("여러 번 검색해도 문서 번호가 이어진다", () => {
  const document = { title: "제목", url: "https://a.com", content: "본문" };
  expect(describeDocuments([document, document], 0)).toBe("[1] 제목\nhttps://a.com\n본문\n\n[2] 제목\nhttps://a.com\n본문");
  expect(describeDocuments([document], 5)).toMatch(/^\[6\] 제목/);
  expect(describeDocuments([], 0)).toContain("찾지 못했다");
});

test("주소가 있을 때만 알리고, 앞의 질문에 쓴 주소는 지금 질문의 주소 뒤에 둔다", () => {
  expect(agentMessages(state(), true)[0].text).not.toContain("readPage");
  const history = [turn("https://a.com/1 요약해줘"), turn("비교해줘", { choice: "https://a.com/2 랑" }), turn("", { answer: null })];
  const asked = state({ question: "https://a.com/3 은?", history });
  expect(givenUrls(asked)).toEqual(["https://a.com/3", "https://a.com/2", "https://a.com/1"]);
  expect(agentMessages(asked, true)[0].text).toContain("1. https://a.com/3\n2. https://a.com/2\n3. https://a.com/1");
  // 도구를 다 써도 읽은 문서의 번호는 붙인다
  expect(agentMessages(asked, false)[0].text).not.toContain("1. https://a.com/3");
  expect(agentMessages(asked, false)[0].text).toContain("readPage로 읽은 문서를 근거로");
});
