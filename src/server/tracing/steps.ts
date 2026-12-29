import { z } from "zod";
import type { spans } from "@/server/db/schema";
import type { Page, Step, Weather } from "@/shared/chat";
import { hostOf } from "@/shared/format";
import { stepLabel } from "@/shared/glossary";

type Span = Pick<
  typeof spans.$inferInsert,
  "id" | "kind" | "name" | "status" | "input" | "output" | "model" | "inputTokens" | "outputTokens" | "startedAt" | "endedAt"
>;

const Text = z.string().min(1);
const ToolCalls = z.object({ messages: z.array(z.object({ toolCalls: z.array(z.object({ name: z.string() })).optional() })) });
const Sources = z.array(z.object({ title: z.string(), url: z.string() }));
const Pages = z.array(z.object({ title: z.string(), url: z.string(), result: z.enum(["full", "cut", "failed"]) }));
const Urls = z.object({ urls: z.array(z.string()) });

/** 실행 기록의 단계를 채팅에 보여줄 모양으로 바꾼다. 갈림길은 바로 앞의 단계에 고른 도구가 있어 뺀다. */
export function toStep(span: Span): Step | null {
  const { id, kind, name, status = "running", output, startedAt, endedAt } = span;
  if (kind === "branch") return null;
  return {
    id,
    kind,
    name,
    status,
    detail: describe(span),
    sources: name === "webSearch" ? (Sources.safeParse(output).data ?? null) : null,
    // 도구가 스스로 만든 값이라 모양을 다시 확인하지 않는다
    weather: name === "getWeather" && status === "success" ? (output as Weather) : null,
    pages: name === "readPage" ? readPages(span) : null,
    startedAt: startedAt.getTime(),
    endedAt: endedAt?.getTime() ?? null,
  };
}

/** 열어 본 주소. 본문은 빼고, 하나도 열지 못해 에러로 끝났으면 넘긴 주소를 모두 실패로 본다. */
function readPages({ status, input, output }: Span): Page[] | null {
  if (status === "error") return Urls.safeParse(input).data?.urls.map((url) => ({ title: url, url, result: "failed" })) ?? null;
  return Pages.safeParse(output).data ?? null;
}

function describe({ kind, name, input, output, model, inputTokens, outputTokens }: Span): string | null {
  if (kind === "llm") {
    const tokens = (inputTokens ?? 0) + (outputTokens ?? 0);
    return [model, tokens > 0 && `토큰 ${tokens.toLocaleString("ko-KR")}개`].filter(Boolean).join(" · ") || null;
  }
  switch (name) {
    case "agent": {
      const calls = ToolCalls.safeParse(output).data?.messages.at(-1)?.toolCalls ?? [];
      const names = new Set(calls.map((call) => stepLabel(call.name) ?? call.name));
      return names.size > 0 ? `고른 도구: ${[...names].join(", ")}` : null;
    }
    // 도구를 쓰기 전의 기록
    case "judge":
      return read(output, "reason");
    case "getWeather":
      return read(input, "place");
    case "webSearch":
      return read(input, "query");
    case "readPage":
      return [...new Set(Urls.safeParse(input).data?.urls.map(hostOf))].join(", ") || null;
    case "askUser":
      // 멈출 때는 되물은 말을, 재개하면 사용자의 답을 내보낸다
      return read(output, "prompt") ?? read(output, "choice");
    default:
      return null;
  }
}

function read(value: unknown, key: string): string | null {
  return typeof value === "object" && value !== null ? (Text.safeParse((value as Record<string, unknown>)[key]).data ?? null) : null;
}
