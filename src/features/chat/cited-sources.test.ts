import { expect, test } from "vitest";
import { citedSources } from "./cited-sources";

const sources = ["가", "나", "다"].map((title) => ({ title, url: `https://${title}.com` }));
const numbers = (answer: string) => citedSources(answer, sources).map((s) => s.number);

test("답변이 가리킨 문서만 원래 번호로 보여준다", () => {
  expect(numbers("답 [3]. 또 다른 답 [1, 3]")).toEqual([1, 3]);
});

test("번호가 없는 답변이면 찾은 문서를 모두 보여준다", () => {
  expect(numbers("답")).toEqual([1, 2, 3]);
});
