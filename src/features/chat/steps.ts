import type { Step } from "@/shared/chat";
import { stepLabel } from "@/shared/glossary";

/** 같은 단계의 새 소식이면 바꾸고, 처음 보는 단계면 뒤에 붙인다 */
export function upsertStep(steps: Step[], step: Step): Step[] {
  return steps.some((s) => s.id === step.id) ? steps.map((s) => (s.id === step.id ? step : s)) : [...steps, step];
}

/** 되묻고 멈춘 곳을 기준으로 앞뒤를 나눈다. 화면에서는 그 사이에 되물은 카드가 들어간다. */
export function splitAtWait(steps: Step[]): [before: Step[], after: Step[]] {
  const index = steps.findIndex((s) => s.status === "waiting") + 1;
  return [steps.slice(0, index), steps.slice(index)];
}

/** 지금 실행 중인 단계들. 바깥부터 안쪽 순서다. */
export const runningSteps = (steps: Step[]) => steps.filter((s) => s.status === "running");

/** 도구로 찾은 것. 문서를 하나라도 찾거나 읽었으면 그것을 근거로 답하므로, 그렇지 않을 때만 검색 실패로 본다. */
export function readFindings(steps: Step[]) {
  const searches = steps.filter((s) => s.name === "webSearch");
  const searched = searches.filter((s) => s.status === "success");
  const pages = new Map(steps.flatMap((s) => s.pages?.map((page) => [page.url, page] as const) ?? []));
  const pageCount = [...pages.values()].filter((page) => page.result !== "failed").length;
  const weather = new Map(steps.flatMap((s) => (s.weather ? [[s.weather.place, s.weather]] : [])));
  return {
    /** 찾은 문서의 수. 검색하지 않았으면 null */
    documentCount: searched.length > 0 ? new Set(searched.flatMap((s) => s.sources?.map(({ url }) => url) ?? [])).size : null,
    searchFailed: searched.length === 0 && pageCount === 0 && searches.some((s) => s.status === "error"),
    weather: weather.size > 0 ? [...weather.values()] : null,
    weatherFailed: steps.some((s) => s.name === "getWeather" && s.status === "error"),
    pages: pages.size > 0 ? [...pages.values()] : null,
    /** 열어서 읽은 문서의 수 */
    pageCount,
  };
}

/** 지금 하는 일을 한 문장으로 설명한다. writing은 답변 글자가 오고 있는지다. */
export function describeRunning(steps: Step[], writing: boolean): string {
  const current = runningSteps(steps).at(-1);
  // 단계가 끝나고 다음 단계가 시작하기 전에는 방금 끝난 것이 마지막이다
  const node = steps.findLast((s) => s.kind === "node");
  if (!current || !node) return steps.length === 0 ? "질문을 보내고 있어요" : "다음 단계로 넘어가고 있어요";
  const details = (name: string) => runningSteps(steps).flatMap((s) => (s.name === name && s.detail ? [s.detail] : []));
  const places = details("getWeather");
  const queries = details("webSearch");
  const hosts = details("readPage");
  const doing = [
    places.length > 0 && `${places.join(", ")} 날씨를 확인하고`,
    hosts.length > 0 && `${hosts.join(", ")} 문서를 읽고`,
    queries.length > 0 && `“${queries[0]}”${queries.length > 1 ? ` 외 ${queries.length - 1}개` : ""} 검색하고`,
  ].filter(Boolean);
  if (doing.length > 0) return `${doing.join(", ")} 있어요`;
  const found = steps.some((s) => s.sources?.length || s.weather || s.pages?.some((page) => page.result !== "failed"));
  switch (node.name) {
    case "agent":
      if (writing) return found ? "찾은 내용으로 답변을 쓰고 있어요" : "답변을 쓰고 있어요";
      return found ? "찾은 내용을 살펴보고 있어요" : "질문을 보고 무엇을 할지 고르고 있어요";
    default:
      return `${stepLabel(node.name) ?? node.name} 단계를 실행하고 있어요`;
  }
}

/** 끝난 뒤 접힌 줄에 쓰는 문장. 몇 초 동안 무엇을 했는지 알려준다. */
export function summarizeSteps(steps: Step[]): string {
  const start = Math.min(...steps.map((s) => s.startedAt));
  const end = Math.max(...steps.map((s) => s.endedAt ?? s.startedAt));
  const seconds = `${Math.max(1, Math.round((end - start) / 1000))}초 동안`;
  const { documentCount, searchFailed, weather, weatherFailed, pages, pageCount } = readFindings(steps);
  if (steps.some((s) => s.status === "canceled")) return `${seconds} 작업하다 중단했어요`;
  // 검색 실패는 답변할 수 있으므로 노드가 실패했을 때만 멈춘 것이다
  if (steps.some((s) => s.kind === "node" && s.status !== "success" && s.status !== "waiting")) return `${seconds} 작업하다 멈췄어요`;
  if (steps.some((s) => s.status === "waiting")) return `${seconds} 생각하고 되물었어요`;
  const results = [
    weather && `${weather.map((w) => w.place).join(", ")} 날씨를 확인했어요`,
    weatherFailed && "날씨 조회 실패",
    pageCount > 0 && `문서 ${pageCount}개를 읽었어요`,
    pages && pageCount < pages.length && "문서 읽기 실패",
    documentCount !== null && `웹에서 ${documentCount}곳을 찾아봤어요`,
    searchFailed && "웹 검색 실패",
  ].filter(Boolean);
  if (results.length > 0) return [`${seconds} 작업했어요`, ...results].join(" · ");
  return `${seconds} 생각했어요`;
}
