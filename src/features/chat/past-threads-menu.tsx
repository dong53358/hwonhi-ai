import { Popover } from "@base-ui/react/popover";
import { History } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/shared/format";
import { pastThreads } from "./past-threads";

type Props = {
  disabled: boolean;
  onOpenThread: (id: string) => void;
  /** 지금 보고 있는 대화인지 */
  isCurrent: (id: string) => boolean;
};

export function PastThreadsMenu({ disabled, onOpenThread, isCurrent }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger disabled={disabled} render={<Button variant="ghost" className="h-10 px-3" />}>
        <History aria-hidden />
        지난 대화
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={4} collisionPadding={16} className="z-10">
          <Popover.Popup className="flex max-h-[min(28rem,var(--available-height))] w-88 max-w-[calc(100vw-2rem)] flex-col rounded-xl border bg-card shadow-lg outline-none">
            <Popover.Title className="border-b px-4 py-3 font-semibold">지난 대화</Popover.Title>
            {/* 열 때마다 새로 그려져 최신 목록을 읽는다 */}
            <ThreadItems
              isCurrent={isCurrent}
              onSelect={(id) => {
                setOpen(false);
                if (!isCurrent(id)) onOpenThread(id);
              }}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ThreadItems({ isCurrent, onSelect }: { isCurrent: (id: string) => boolean; onSelect: (id: string) => void }) {
  const [threads] = useState(pastThreads.list);
  if (threads.length === 0) {
    return <p className="px-4 py-6 text-center text-sm text-muted-foreground">아직 지난 대화가 없어요.</p>;
  }
  return (
    <ul className="divide-y overflow-y-auto [scrollbar-width:thin]">
      {threads.map(({ id, title, askedAt, waiting }) => (
        <li key={id}>
          <button
            type="button"
            aria-current={isCurrent(id) ? "true" : undefined}
            onClick={() => onSelect(id)}
            className="flex w-full cursor-pointer flex-col gap-0.5 px-4 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-current:bg-secondary"
          >
            <span className="w-full truncate font-medium">{title}</span>
            <span className="flex w-full items-center gap-2 text-sm text-muted-foreground tabular-nums">
              {formatDateTime(new Date(askedAt))}
              {isCurrent(id) && <span>보고 있는 대화</span>}
              {waiting && <span className="ml-auto rounded-md bg-waiting px-1.5 text-waiting-foreground">응답 대기</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
