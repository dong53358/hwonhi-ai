import { after } from "next/server";
import type { z } from "zod";
import type { ChatError, ChatEvent, ChatListeners, ChatResult } from "@/shared/chat";
import { ModelUnavailableError } from "./agent/model";
import { ChatConflictError } from "./agent/thread-lock";
import { QuestionLimitError } from "./question-usage";
import { RegionBlockedError } from "./region";
import { ThreadNotFoundError } from "./threads";

export function fail(status: number, error: string) {
  return Response.json({ error } satisfies ChatError, { status });
}

/** 화면에 보여줄 문장으로 바꾼다. 내부 에러의 내용은 내보내지 않고 fallback을 보여준다. */
function toFailure(error: unknown, fallback: string) {
  if (error instanceof ThreadNotFoundError) return { status: 404, message: error.message };
  if (error instanceof RegionBlockedError) return { status: 403, message: error.message };
  if (error instanceof ChatConflictError) return { status: 409, message: error.message };
  if (error instanceof QuestionLimitError) return { status: 429, message: error.message };
  if (error instanceof ModelUnavailableError) {
    console.error("AI를 쓰지 못했습니다.", error.cause);
    return { status: 503, message: error.message };
  }
  console.error("대화 요청을 처리하지 못했습니다.", error);
  return { status: 500, message: fallback };
}

export function failWith(error: unknown, fallback: string) {
  const { status, message } = toFailure(error, fallback);
  return fail(status, message);
}

/**
 * 요청을 검사해 실행하고, 단계가 바뀌거나 답변 글자가 올 때마다 ChatEvent를 한 줄씩 보낸다.
 * 첫 단계도 시작하지 못한 실패는 상태 코드로 알린다.
 */
export async function respondToChat<T>(
  request: Request,
  schema: z.ZodType<T>,
  run: (body: T, listeners: ChatListeners) => Promise<ChatResult>,
) {
  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "요청 형식이 올바르지 않아요.");

  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array>;
  // 새로고침해서 받는 쪽이 사라져도 실행은 끝까지 한다. 다시 불러오면 답변이 보인다. 중단은 따로 요청받는다.
  let open = true;
  const stream = new ReadableStream<Uint8Array>({
    start: (c) => {
      controller = c;
    },
    cancel: () => {
      open = false;
    },
  });
  const send = (event: ChatEvent) => {
    if (open) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
  };

  const firstStep = Promise.withResolvers<null>();
  const listeners: ChatListeners = {
    onStep: (step) => {
      send({ type: "step", step });
      firstStep.resolve(null);
    },
    onText: (text) => send({ type: "text", text }),
  };
  const finished = run(body.data, listeners).then(
    (result) => ({ result, failure: null }),
    (error: unknown) => ({ result: null, failure: toFailure(error, "답변을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.") }),
  );

  // 응답이 끝나거나 받는 쪽이 떠나도, 답변과 기록을 저장할 때까지 서버를 멈추지 않게 한다
  after(() => finished);

  const early = await Promise.race([firstStep.promise, finished]);
  if (early?.failure) return fail(early.failure.status, early.failure.message);

  void finished.then(({ result, failure }) => {
    send(failure ? { type: "error", error: failure.message } : { type: "result", result });
    if (open) controller.close();
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      // 압축기나 프록시가 모아 두었다가 한꺼번에 보내지 않게 한다
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
