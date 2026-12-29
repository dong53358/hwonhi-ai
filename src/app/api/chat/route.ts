import { z } from "zod";
import { getChat } from "@/server/agent/chat";
import { respondToChat } from "@/server/chat-response";
import { countQuestion, isLimited, QuestionLimitError } from "@/server/question-usage";
import { claimThread, dropThread, saveAsked, saveWaiting } from "@/server/threads";
import { getVisitorId } from "@/server/viewer";
import { MAX_NICKNAME_LENGTH, MAX_QUESTION_LENGTH } from "@/shared/chat";

const Body = z.object({
  threadId: z.uuid(),
  question: z.string().trim().min(1).max(MAX_QUESTION_LENGTH),
  nickname: z.string().trim().min(1).max(MAX_NICKNAME_LENGTH).optional(),
  rewind: z.object({ checkpointId: z.uuid().nullable() }).optional(),
});

export async function POST(request: Request) {
  return respondToChat(request, Body, async ({ threadId, question, nickname, rewind }, listeners) => {
    const visitorId = await getVisitorId();
    const created = await claimThread(threadId, visitorId, question);
    // AI와 검색을 부르기 직전이다. 받을 수 없는 요청은 여기까지 오지 않아 세지 않는다.
    const onAccepted = async (firstQuestion: string) => {
      if (isLimited()) await countQuestion(visitorId);
      await saveAsked(threadId, firstQuestion);
    };
    const result = await getChat()
      .ask(threadId, question, { nickname, rewind, onAccepted, ...listeners })
      .catch(async (error: unknown) => {
        // 첫 질문을 받지 않은 대화를 두면 지난 대화에 빈 대화가 남는다
        if (created && error instanceof QuestionLimitError) await dropThread(threadId);
        throw error;
      });
    await saveWaiting(threadId, result.status === "waiting");
    return result;
  });
}
