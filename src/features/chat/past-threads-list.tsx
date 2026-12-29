import { Menu } from "@base-ui/react/menu";
import { Ellipsis, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PastThread } from "@/shared/chat";
import { formatDateTime } from "@/shared/format";
import { DeleteThreadDialog } from "./delete-thread";
import { pastThreads, usePastThreads } from "./past-threads";
import { threadUrl, useThreadId } from "./thread-url";

export function PastThreadsList({ onNavigate }: { onNavigate?: () => void }) {
  const currentId = useThreadId();
  const { threads, failed } = usePastThreads();
  const router = useRouter();
  const [deleting, setDeleting] = useState<PastThread | null>(null);
  /** 지울지 묻는 창을 닫으면 초점이 돌아갈 버튼 */
  const moreButton = useRef<HTMLButtonElement | null>(null);

  function leaveDeleted(id: string) {
    // 지우는 사이에 다른 대화로 옮겼으면 그대로 둔다. 지운 대화의 주소는 뒤로 가기에 남기지 않는다.
    if (window.location.pathname !== threadUrl(id)) return;
    router.replace("/chat");
    onNavigate?.();
  }

  const dialog = (
    <DeleteThreadDialog
      thread={deleting}
      onClose={() => setDeleting(null)}
      onDeleted={leaveDeleted}
      finalFocus={() => (moreButton.current?.isConnected ? moreButton.current : null)}
    />
  );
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
  if (threads.length === 0) {
    return (
      <>
        <p className="px-3 py-2 text-sm text-muted-foreground">아직 지난 대화가 없어요.</p>
        {dialog}
      </>
    );
  }
  return (
    <>
      <ul className="flex flex-col gap-0.5">
        {threads.map((thread) => {
          const { id, title, askedAt, waiting } = thread;
          return (
            <li key={id} className="relative">
              <Link
                href={threadUrl(id)}
                // 대화는 화면이 따로 불러오므로 미리 받아 둘 것이 없다
                prefetch={false}
                title={title}
                aria-current={id === currentId ? "page" : undefined}
                onClick={onNavigate}
                className="flex w-full flex-col rounded-lg py-2 pr-11 pl-3 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-current:bg-secondary"
              >
                <span className="w-full truncate text-[0.9375rem]">{title}</span>
                <span className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                  {formatDateTime(new Date(askedAt))}
                  {waiting && <span className="rounded-md bg-waiting px-1.5 text-waiting-foreground">응답 대기</span>}
                </span>
              </Link>
              <Menu.Root>
                <Menu.Trigger
                  render={<Button variant="ghost" className="absolute top-1/2 right-1 size-9 -translate-y-1/2 text-muted-foreground" />}
                  aria-label={`${title} 메뉴`}
                  onClick={(event) => {
                    moreButton.current = event.currentTarget as HTMLButtonElement;
                  }}
                >
                  <Ellipsis aria-hidden />
                </Menu.Trigger>
                <Menu.Portal>
                  {/* 좁은 화면의 메뉴(z-20)보다 위에 뜬다 */}
                  <Menu.Positioner align="end" sideOffset={4} collisionPadding={8} className="z-30">
                    <Menu.Popup className="min-w-32 rounded-lg border bg-card p-1 shadow-lg outline-none">
                      <Menu.Item
                        onClick={() => setDeleting(thread)}
                        className="flex h-10 cursor-pointer items-center gap-2 rounded-md px-3 text-sm text-destructive outline-none data-highlighted:bg-muted [&_svg]:size-4"
                      >
                        <Trash2 aria-hidden />
                        삭제
                      </Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </li>
          );
        })}
      </ul>
      {dialog}
    </>
  );
}
