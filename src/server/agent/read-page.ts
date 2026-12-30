import { tool } from "@langchain/core/tools";
import { z } from "zod";
import type { Page } from "@/shared/chat";

export type PageContent = Page & { content: string };
/** 넘긴 주소마다 하나씩, 넘긴 순서로 돌려준다. 하나도 열지 못하면 PageError를 던진다. */
export type ReadPages = (urls: string[], signal?: AbortSignal) => Promise<PageContent[]>;

/** 문서를 하나도 열지 못했다. 답변은 할 수 있으므로 그래프가 잡아서 처리한다. */
export class PageError extends Error {
  name = "PageError";
}

/** 한 번에 읽을 수 있는 문서 */
export const MAX_PAGES = 3;
/** 한 번에 읽는 글자를 모두 합친 수. 시험한 문서 13개는 이 안에서 끝까지 읽혔다. */
const MAX_CHARS = 24_000;
const TIMEOUT_MS = 10_000;

const TavilyResponse = z.object({
  results: z.array(z.object({ url: z.string(), title: z.string().nullish(), raw_content: z.string().nullish() })),
});

/** 읽은 문서 5개에 Tavily 크레딧 1개를 쓴다. 열지 못한 문서는 세지 않는다. */
export const readTavily: ReadPages = async (urls, signal) => {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch("https://api.tavily.com/extract", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.TAVILY_API_KEY}`, "Content-Type": "application/json" },
      // 느린 문서 하나 때문에 모두 놓치지 않게, 우리가 끊기 전에 받은 것부터 돌려받는다
      body: JSON.stringify({ urls, timeout: TIMEOUT_MS / 1000 - 1 }),
      signal: AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), ...(signal ? [signal] : [])]),
    });
    body = await response.json().catch(() => null);
  } catch (error) {
    throw new PageError("문서를 읽는 서비스에 연결하지 못했습니다.", { cause: error });
  }
  if (!response.ok) throw new PageError(`문서를 읽는 서비스가 요청을 거절했습니다. (HTTP ${response.status})`);
  const parsed = TavilyResponse.safeParse(body);
  if (!parsed.success) throw new PageError("읽은 문서를 받지 못했습니다.");

  // 받는 순서는 정해져 있지 않다
  const opened = new Map(parsed.data.results.map(({ url, title, raw_content }) => [normalize(url), { title, content: cleanPage(raw_content ?? "") }]));
  const pages = urls.map((url) => ({ url, ...opened.get(normalize(url)) }));
  const count = pages.filter((page) => page.content).length;
  if (count === 0) throw new PageError("문서를 열지 못했습니다.");
  const limit = Math.floor(MAX_CHARS / count);
  return pages.map(({ url, title, content = "" }) => ({
    url,
    title: title?.trim() || url,
    result: !content ? "failed" : content.length > limit ? "cut" : "full",
    // 이모지는 글자 두 개로 세므로, 반만 남으면 그것도 뺀다
    content: content.slice(0, limit).replace(/[\ud800-\udbff]$/, ""),
  }));
};

const normalize = (url: string) => (URL.canParse(url) ? new URL(url).href : url);

/**
 * 링크의 주소. 위키백과처럼 괄호가 한 겹 든 것까지 본다.
 * 여는 괄호를 만나면 멈추게 해서, 닫지 않은 괄호가 아무리 많은 문서도 글자 수만큼만 걸린다.
 */
const TARGET = String.raw`\([^()]*(?:\([^()]*\)[^()]*)*\)`;
const IMAGE = new RegExp(String.raw`!\[[^[\]]*\]${TARGET}`, "g");
const LINK = new RegExp(String.raw`\[([^[\]]*)\]${TARGET}`, "g");

/** 그림과 링크의 주소는 답에 쓰이지 않으면서 글자의 절반을 넘기도 해서 지운다 */
export function cleanPage(markdown: string) {
  return markdown
    .replace(IMAGE, "")
    .replace(LINK, "$1")
    .replace(/[\u200b\u00a0]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n/g, "\n")
    .trim();
}

/** AI에게 보여주는 도구. AI는 번호만 고르고 주소는 코드가 찾으므로, 없는 주소를 지어내 열 수 없다. */
export const readPageTool = {
  name: "readPage",
  description: "사용자가 대화에 쓴 주소의 문서를 열어 본문을 읽는다. 여러 개를 읽을 때는 한 번에 번호를 모아 부른다.",
  schema: z.object({ numbers: z.array(z.number().int()).describe(`읽을 주소의 번호. 최대 ${MAX_PAGES}개`) }),
};

/** 실제로 실행하는 도구. 실행 기록에 번호가 아니라 주소가 남는다. */
export function createReadPage(read: ReadPages) {
  return tool(({ urls }, config) => read(urls, config?.signal), {
    name: readPageTool.name,
    description: readPageTool.description,
    schema: z.object({ urls: z.array(z.string()) }),
  });
}

/** AI가 고른 번호의 주소. 없는 번호는 뺀다. */
export function pickUrls(args: unknown, urls: string[]) {
  const numbers = readPageTool.schema.safeParse(args).data?.numbers ?? [];
  return [...new Set(numbers)].flatMap((n) => urls[n - 1] ?? []);
}

/** 주소 바로 뒤에 붙여 쓴 조사. 주소에도 한글이 들어갈 수 있어 한글을 모두 자르지는 않는다. */
const PARTICLE = /(?<=[\x21-\x7e])(?:을|를|은|는|이|가|의|에|에서|에는|도|만|와|과|랑|이랑|로|으로|하고|이거|라는|부터)$/;

/** 글에 든 웹 주소. 뒤에 붙은 문장 부호와 조사는 뺀다. */
export function urlsIn(text: string): string[] {
  const urls = (text.match(/https?:\/\/[^\s<>"'`]+/g) ?? []).flatMap((found) => {
    const url = trimEnd(trimEnd(found).replace(PARTICLE, ""));
    return URL.canParse(url) && new URL(url).hostname.includes(".") ? [new URL(url).href] : [];
  });
  return [...new Set(urls)];
}

function trimEnd(url: string): string {
  const trimmed = url.replace(/[.,!?;:…’”」』\]}]+$/, "");
  // 위키백과처럼 괄호가 든 주소가 있어, 짝이 없는 닫는 괄호만 뺀다
  const extra = trimmed.endsWith(")") && trimmed.split(")").length > trimmed.split("(").length;
  if (extra) return trimEnd(trimmed.slice(0, -1));
  return trimmed;
}

/** 읽은 문서를 AI에게 보여줄 글로 바꾼다. 번호는 검색한 문서에 이어 붙이고, 열지 못한 문서에는 붙이지 않는다. */
export function describePages(pages: PageContent[], foundBefore: number) {
  let number = foundBefore;
  return pages
    .map(({ url, title, result, content }) => {
      if (result === "failed") return `${url}\n열지 못했다. 내용을 짐작하지 말고 열지 못했다고 말한다.`;
      return `[${++number}] ${title}\n${url}\n${content}${result === "cut" ? "\n(길어서 뒷부분은 읽지 않았다)" : ""}`;
    })
    .join("\n\n");
}
