import type { Source } from "@/shared/chat";

/** 답변이 [1], [2, 3]처럼 가리킨 문서만 고른다. 번호를 붙이지 않은 답변이면 찾은 문서를 모두 보여준다. */
export function citedSources(answer: string, sources: Source[]) {
  const numbers = new Set([...answer.matchAll(/\[([\d,\s]+)\]/g)].flatMap(([, list]) => list.split(",").map(Number)));
  const numbered = sources.map((source, index) => ({ ...source, number: index + 1 }));
  const cited = numbered.filter(({ number }) => numbers.has(number));
  return cited.length > 0 ? cited : numbered;
}
