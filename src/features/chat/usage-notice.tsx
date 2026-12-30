import Link from "next/link";
import { REGION_BLOCKED } from "@/shared/chat";
import { isUsedUp, useQuestionUsage } from "./question-usage";

/** 오늘 질문한 횟수. 질문할 수 없으면 이유를 알려준다. */
export function UsageNotice() {
  const usage = useQuestionUsage();
  // 횟수를 제한하지 않는 서버
  if (usage === null) return null;
  return (
    // 불러오는 동안에도 자리를 잡아 두어 입력칸이 밀리지 않게 한다
    <p role="status" className="mt-2 min-h-5 text-center text-sm break-keep text-muted-foreground">
      {usage?.regionBlocked && REGION_BLOCKED}
      {usage && !usage.regionBlocked && (
        <>
          {usage.totalFull && usage.used < usage.limit ? (
            "오늘 사이트 전체 질문이 모두 찼어요"
          ) : (
            <>
              오늘 질문 <span className="font-medium text-foreground tabular-nums">{`${usage.used}/${usage.limit}`}</span>
            </>
          )}
          {isUsedUp(usage) && (
            <>
              {" · 내일 다시 물어볼 수 있어요 · "}
              <Link href="/traces" className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                실행 기록 보기
              </Link>
            </>
          )}
        </>
      )}
    </p>
  );
}
