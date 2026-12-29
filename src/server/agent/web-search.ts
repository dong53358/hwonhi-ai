import { tool } from "@langchain/core/tools";
import { z } from "zod";

export type SearchResult = { title: string; url: string; content: string };
export type Search = (query: string, signal?: AbortSignal) => Promise<SearchResult[]>;

/** 검색 서비스의 문제. 답변은 할 수 있으므로 그래프가 잡아서 처리한다. */
export class WebSearchError extends Error {
  name = "WebSearchError";
}

const MAX_RESULTS = 5;
const TIMEOUT_MS = 10_000;

const TavilyResponse = z.object({
  results: z.array(z.object({ title: z.string(), url: z.string(), content: z.string() })),
});

/** 기본 검색 한 번에 Tavily 크레딧 1개를 쓴다 */
export const searchTavily: Search = async (query, signal) => {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.TAVILY_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, max_results: MAX_RESULTS }),
      signal: AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), ...(signal ? [signal] : [])]),
    });
    body = await response.json().catch(() => null);
  } catch (error) {
    throw new WebSearchError("검색 서비스에 연결하지 못했습니다.", { cause: error });
  }
  if (!response.ok) throw new WebSearchError(`검색 서비스가 요청을 거절했습니다. (HTTP ${response.status})`);
  const parsed = TavilyResponse.safeParse(body);
  if (!parsed.success) throw new WebSearchError("검색 결과를 읽지 못했습니다.");
  // 화면에서 링크로 쓰므로 웹 주소만 남긴다
  return parsed.data.results.filter(({ url }) => /^https?:\/\//.test(url));
};

export function createWebSearch(search: Search) {
  return tool(({ query }, config) => search(query, config?.signal), {
    name: "webSearch",
    description: "웹에서 최신 정보를 검색한다. 서로 다른 것을 찾을 때는 나눠서 부른다. 오늘부터 7일 안의 날씨는 getWeather로 조회한다.",
    schema: z.object({
      query: z.string().describe("앞의 대화를 반영해 그것만 봐도 뜻이 통하는 검색어. 때가 중요하면 연도와 월을 정확히 넣는다"),
    }),
  });
}
