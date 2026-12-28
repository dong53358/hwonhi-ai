import type { z } from "zod";
import type { ChatError, ChatResult } from "@/shared/chat";
import { ChatConflictError } from "./agent/support";

export function fail(status: number, error: string) {
  return Response.json({ error } satisfies ChatError, { status });
}

/** 요청을 검사해 실행하고, 결과나 화면에 보여줄 에러 문장을 돌려준다 */
export async function respondToChat<T>(
  request: Request,
  schema: z.ZodType<T>,
  run: (body: T) => Promise<ChatResult>,
) {
  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "요청 형식이 올바르지 않아요.");
  try {
    return Response.json(await run(body.data));
  } catch (error) {
    if (error instanceof ChatConflictError) return fail(409, error.message);
    console.error("상담 실행에 실패했습니다.", error);
    return fail(500, "답변을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  }
}
