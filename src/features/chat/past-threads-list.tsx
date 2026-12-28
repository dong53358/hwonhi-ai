import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/shared/format";
import { pastThreads, usePastThreads } from "./past-threads";
import { threadUrl, useThreadId } from "./thread-url";

export function PastThreadsList({ onNavigate }: { onNavigate?: () => void }) {
  const currentId = useThreadId();
  const { threads, failed } = usePastThreads();
  if (!threads) {
    // 불러오는 동안에는 비워 둔다. 비었다고 하면 문구가 깜빡인다.
    if (!failed) return null;
    return (
      <div className="px-3 py-2 text-sm text-muted-foreground">
        <p>지난 대화를 불러오지 못했어요.</p>
        <Button variant="outline" className="mt-2 h-9 px-3" onClick={() => void pastThreads.refresh()}>
          다시 불러오기
        </Button>
      </div>
    );
  }
  if (threads.length === 0) return <p className="px-3 py-2 text-sm text-muted-foreground">아직 지난 대화가 없어요.</p>;
  return (
    <ul className="flex flex-col gap-0.5">
      {threads.map(({ id, title, askedAt, waiting }) => (
        <li key={id}>
          <Link
            href={threadUrl(id)}
            // 대화는 화면이 따로 불러오므로 미리 받아 둘 것이 없다
            prefetch={false}
            title={title}
            aria-current={id === currentId ? "page" : undefined}
            onClick={onNavigate}
            className="flex w-full flex-col rounded-lg px-3 py-2 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-current:bg-secondary"
          >
            <span className="w-full truncate text-[0.9375rem]">{title}</span>
            <span className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
              {formatDateTime(new Date(askedAt))}
              {waiting && <span className="rounded-md bg-waiting px-1.5 text-waiting-foreground">응답 대기</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
