import { expect, test } from "vitest";
import type { Step, Weather } from "@/shared/chat";
import { describeRunning, readFindings, splitAtWait, summarizeSteps, upsertStep } from "./steps";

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

const weather = (place: string, patch: Partial<Step> = {}) =>
  step("getWeather", { kind: "tool", detail: place, weather: { place } as Weather, ...patch });

test("날씨와 검색을 함께 하면 둘 다 설명한다", () => {
  const [seoul, jeju] = ["서울", "제주"].map((place) => weather(place, { ...running, weather: null }));
  expect(describeRunning([step("useTools", running), seoul, jeju], false)).toBe("서울, 제주 날씨를 확인하고 있어요");
  expect(describeRunning([step("useTools", running), seoul, search({ ...running, sources: null })], false)).toBe("서울 날씨를 확인하고, “서울 전시” 검색하고 있어요");
  expect(describeRunning([step("useTools"), weather("서울"), step("agent", running)], true)).toBe("찾은 내용으로 답변을 쓰고 있어요");
  expect(summarizeSteps([weather("서울"), weather("제주"), search()])).toBe("1초 동안 작업했어요 · 서울, 제주 날씨를 확인했어요 · 웹에서 1곳을 찾아봤어요");
  expect(summarizeSteps([weather("서울", { status: "error", weather: null })])).toBe("1초 동안 작업했어요 · 날씨 조회 실패");
});

const page = (path: string, result: "full" | "cut" | "failed" = "full") => ({ title: path, url: `https://a.com/${path}`, result });
const reading = (patch: Partial<Step> = {}) => step("readPage", { kind: "tool", detail: "a.com", pages: [page("가")], ...patch });

test("문서를 읽으면 어느 사이트를 몇 개 읽었는지 알려준다", () => {
  expect(describeRunning([step("useTools", running), reading({ ...running, pages: null })], false)).toBe("a.com 문서를 읽고 있어요");
  expect(describeRunning([step("useTools"), reading(), step("agent", running)], true)).toBe("찾은 내용으로 답변을 쓰고 있어요");
  expect(summarizeSteps([reading()])).toBe("1초 동안 작업했어요 · 문서 1개를 읽었어요");
  expect(summarizeSteps([reading({ pages: [page("가"), page("나", "failed")] })])).toBe("1초 동안 작업했어요 · 문서 1개를 읽었어요 · 문서 읽기 실패");
  expect(summarizeSteps([reading({ status: "error", pages: [page("가", "failed")] })])).toBe("1초 동안 작업했어요 · 문서 읽기 실패");
  // 읽은 문서를 근거로 답하므로 검색 실패로 보지 않는다
  const failedSearch = search({ status: "error", sources: null });
  expect(readFindings([reading(), failedSearch]).searchFailed).toBe(false);
  expect(readFindings([reading({ pages: [page("가", "failed")] }), failedSearch]).searchFailed).toBe(true);
});

test("같은 단계는 바꾸고 새 단계는 뒤에 붙인다", () => {
  const steps = upsertStep(upsertStep([], step("agent", running)), step("useTools", running));
  expect(upsertStep(steps, step("agent")).map((s) => `${s.name} ${s.status}`)).toEqual(["agent success", "useTools running"]);
});

test("지금 하는 일을 실제 값으로 설명한다", () => {
  const searching = search({ ...running, sources: null });
  expect(describeRunning([], false)).toBe("질문을 보내고 있어요");
  expect(describeRunning([step("agent", running)], false)).toContain("무엇을 할지 고르고");
  expect(describeRunning([step("agent", running)], true)).toBe("답변을 쓰고 있어요");
  expect(describeRunning([step("agent"), step("useTools", running), searching], false)).toBe("“서울 전시” 검색하고 있어요");
  expect(describeRunning([step("agent"), step("useTools", running), searching, { ...searching, detail: "부산 전시" }], false)).toBe("“서울 전시” 외 1개 검색하고 있어요");
  expect(describeRunning([step("useTools"), search(), step("agent", running)], false)).toBe("찾은 내용을 살펴보고 있어요");
  expect(describeRunning([step("useTools"), search(), step("agent", running)], true)).toBe("찾은 내용으로 답변을 쓰고 있어요");
  expect(describeRunning([step("agent")], false)).toBe("다음 단계로 넘어가고 있어요");
});

test("끝나면 몇 초 동안 무엇을 했는지 알려준다", () => {
  const reply = step("agent", { startedAt: 1000, endedAt: 5600 });
  expect(summarizeSteps([step("agent"), reply])).toBe("6초 동안 생각했어요");
  expect(summarizeSteps([step("agent"), search(), reply])).toBe("6초 동안 작업했어요 · 웹에서 1곳을 찾아봤어요");
  expect(summarizeSteps([step("agent"), search({ status: "error", sources: null }), reply])).toBe("6초 동안 작업했어요 · 웹 검색 실패");
  // 같은 문서는 한 번만 세고, 하나라도 찾았으면 실패가 아니다
  expect(summarizeSteps([search(), search(), search({ status: "error", sources: null }), reply])).toBe("6초 동안 작업했어요 · 웹에서 1곳을 찾아봤어요");
  expect(summarizeSteps([step("agent"), step("askUser", { status: "waiting" })])).toBe("1초 동안 생각하고 되물었어요");
  expect(summarizeSteps([step("agent", { status: "error" })])).toBe("1초 동안 작업하다 멈췄어요");
  expect(summarizeSteps([step("agent"), step("agent", { status: "canceled" })])).toBe("1초 동안 작업하다 중단했어요");
  // 연결이 끊기면 실행 중인 채로 남는다
  expect(summarizeSteps([step("agent", running)])).toBe("1초 동안 작업하다 멈췄어요");
});

test("되물은 곳에서 앞뒤로 나눈다", () => {
  const steps = [step("agent"), step("askUser", { status: "waiting" }), step("agent")];
  expect(splitAtWait(steps).map((part) => part.map((s) => s.name))).toEqual([["agent", "askUser"], ["agent"]]);
  expect(splitAtWait([step("agent")])).toMatchObject([[], [{ name: "agent" }]]);
});
