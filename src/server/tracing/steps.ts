import { z } from "zod";
import type { spans } from "@/server/db/schema";
import type { Step } from "@/shared/chat";

type Span = Pick<
  typeof spans.$inferInsert,
  "id" | "kind" | "name" | "status" | "input" | "output" | "model" | "inputTokens" | "outputTokens" | "startedAt" | "endedAt"
>;

const Text = z.string().min(1);
const Sources = z.array(z.object({ title: z.string(), url: z.string() }));

/** 실행 기록의 단계를 채팅에 보여줄 모양으로 바꾼다. 갈림길은 바로 앞의 "질문 판단"에 이유가 있어 뺀다. */
export function toStep(span: Span): Step | null {
  const { id, kind, name, status = "running", output, startedAt, endedAt } = span;
  // canceled는 trace에만 쓴다
  if (kind === "branch" || status === "canceled") return null;
  return {
    id,
    kind,
    name,
    status,
    detail: describe(span),
    sources: name === "webSearch" ? (Sources.safeParse(output).data ?? null) : null,
    startedAt: startedAt.getTime(),
    endedAt: endedAt?.getTime() ?? null,
  };
}

function describe({ kind, name, input, output, model, inputTokens, outputTokens }: Span): string | null {
  if (kind === "llm") {
    const tokens = (inputTokens ?? 0) + (outputTokens ?? 0);
    return [model, tokens > 0 && `토큰 ${tokens.toLocaleString("ko-KR")}개`].filter(Boolean).join(" · ") || null;
  }
  switch (name) {
    case "judge":
      return read(output, "reason");
    case "webSearch":
      return read(input, "query");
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
