import { expect, test } from "vitest";
import type { Step } from "@/shared/chat";
import { describeRunning, splitAtWait, summarizeSteps, upsertStep } from "./steps";

const step = (name: string, patch: Partial<Step> = {}): Step => ({
  id: name,
  kind: "node",
  name,
  status: "success",
  detail: null,
  sources: null,
  startedAt: 0,
  endedAt: 1000,
  ...patch,
});
const running = { status: "running", endedAt: null } as const;
const search = (patch: Partial<Step> = {}) => step("webSearch", { kind: "tool", detail: "서울 전시", sources: [{ title: "가", url: "https://a.com" }], ...patch });

test("같은 단계는 바꾸고 새 단계는 뒤에 붙인다", () => {
  const steps = upsertStep(upsertStep([], step("judge", running)), step("searchWeb", running));
  expect(upsertStep(steps, step("judge")).map((s) => `${s.name} ${s.status}`)).toEqual(["judge success", "searchWeb running"]);
});

test("지금 하는 일을 실제 값으로 설명한다", () => {
  expect(describeRunning([])).toBe("질문을 보내고 있어요");
  expect(describeRunning([step("judge", running)])).toContain("무엇을 할지 고르고");
  expect(describeRunning([step("judge"), step("searchWeb", running), search({ ...running, sources: null })])).toBe("“서울 전시” 검색하고 있어요");
  expect(describeRunning([step("searchWeb"), search(), step("reply", running)])).toBe("찾은 내용으로 답변을 쓰고 있어요");
  expect(describeRunning([step("judge"), step("reply", running)])).toBe("답변을 쓰고 있어요");
  expect(describeRunning([step("judge")])).toBe("다음 단계로 넘어가고 있어요");
});

test("끝나면 몇 초 동안 무엇을 했는지 알려준다", () => {
  const reply = step("reply", { startedAt: 1000, endedAt: 5600 });
  expect(summarizeSteps([step("judge"), reply])).toBe("6초 동안 생각했어요");
  expect(summarizeSteps([step("judge"), search(), reply])).toBe("6초 동안 작업했어요 · 웹에서 1곳을 찾아봤어요");
  expect(summarizeSteps([step("judge"), search({ status: "error", sources: null }), reply])).toBe("6초 동안 작업했어요 · 웹 검색 실패");
  expect(summarizeSteps([step("judge"), step("askUser", { status: "waiting" })])).toBe("1초 동안 생각하고 되물었어요");
  expect(summarizeSteps([step("judge", { status: "error" })])).toBe("1초 동안 작업하다 멈췄어요");
  expect(summarizeSteps([step("judge"), step("reply", { status: "canceled" })])).toBe("1초 동안 작업하다 중단했어요");
  // 연결이 끊기면 실행 중인 채로 남는다
  expect(summarizeSteps([step("judge", running)])).toBe("1초 동안 작업하다 멈췄어요");
});

test("되물은 곳에서 앞뒤로 나눈다", () => {
  const steps = [step("judge"), step("askUser", { status: "waiting" }), step("reply")];
  expect(splitAtWait(steps).map((part) => part.map((s) => s.name))).toEqual([["judge", "askUser"], ["reply"]]);
  expect(splitAtWait([step("reply")])).toMatchObject([[], [{ name: "reply" }]]);
});
