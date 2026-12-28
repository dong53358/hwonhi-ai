import { expect, test } from "vitest";
import type { Turn } from "@/shared/chat";
import { newTurn } from "./conversation";
import { cleanAnswer, describeToday, dropUnknownCitations, judgeMessages, readJudgment, replyMessages } from "./prompts";
import { type ChatStateType, newQuestion } from "./state";

const judgment = { reason: "이유", action: "clarify", searchQuery: "", clarifyPrompt: "어느 쪽인가요?", clarifyOptions: ["가", " 나 ", "가"] };
const read = (patch: object, choice: string | null = null) => readJudgment(JSON.stringify({ ...judgment, ...patch }), { question: "질문", choice });

test("되물을 보기는 다듬고 겹치는 것을 뺀다", () => {
  expect(read({})).toEqual({ action: "clarify", reason: "이유", clarification: { prompt: "어느 쪽인가요?", options: ["가", "나"] } });
});

test("이미 되물었으면 다시 되묻지 않고 검색한다", () => {
  expect(read({}, "가")).toMatchObject({ action: "search", searchQuery: "질문 (가)" });
});

test.each([{ clarifyOptions: ["하나"] }, { clarifyPrompt: " " }])("고를 수 없는 되묻기는 보여주지 않는다 (%j)", (patch) => {
  expect(read(patch)).toMatchObject({ action: "search", searchQuery: "질문" });
});

test("검색어가 비었으면 질문으로 검색한다", () => {
  expect(read({ action: "search" })).toEqual({ action: "search", reason: "이유", searchQuery: "질문" });
});

test.each(["JSON이 아님", "{}", '{"action":"delete"}'])("읽을 수 없는 판단이면 질문 그대로 검색한다 (%s)", (text) => {
  expect(readJudgment(text, { question: "질문", choice: null })).toMatchObject({ action: "search", searchQuery: "질문" });
});

test.each([
  ["월요일", "2026-12-28T03:00:00Z", "2027년 1월 2일 토요일과 2027년 1월 3일 일요일"],
  ["토요일", "2027-01-02T03:00:00Z", "2027년 1월 2일 토요일과 2027년 1월 3일 일요일"],
  ["일요일", "2027-01-03T03:00:00Z", "2027년 1월 2일 토요일과 2027년 1월 3일 일요일"],
  // 세계 표준시로는 아직 일요일이다
  ["한국만 월요일", "2027-01-03T16:00:00Z", "2027년 1월 9일 토요일과 2027년 1월 10일 일요일"],
])("이번 주말의 날짜를 알려준다: %s", (_, now, weekend) => {
  expect(describeToday(new Date(now))).toContain(`이번 주말은 ${weekend}`);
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
  const messages = judgeMessages(state({ history, clarification: { prompt: "언제?", options: ["가", "나"] }, choice: "여행" }));
  expect(messages.filter((m) => m.type === "human").map((m) => m.text)).toEqual([
    "질문3",
    "질문4",
    "질문5",
    "질문6",
    "질문7",
    "파리 (지금)",
    "지금 질문\n\n(되물은 질문: 언제?\n내 답: 여행)",
  ]);
});

test("검색한 결과에 따라 모델에게 다르게 알린다", () => {
  const guide = (patch: Partial<ChatStateType>) => replyMessages(state(patch))[0].text;
  expect(guide({ searchFailed: true })).toContain("검색에 실패했다");
  expect(guide({ searchResults: [] })).toContain("찾지 못했다");
  expect(guide({})).toContain("검색하지 않았다");
  expect(guide({ searchResults: [{ title: "제목", url: "https://a.com", content: "본문" }] })).toContain("[1] 제목\nhttps://a.com\n본문");
});
