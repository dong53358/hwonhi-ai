import { Popover } from "@base-ui/react/popover";
import { UserRound } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { MAX_NICKNAME_LENGTH } from "@/shared/chat";
import { cleanNickname, suggestNickname } from "./nickname";

type FormProps = {
  /** 지금 닉네임. 없으면 하나 지어서 채워 둔다. */
  nickname?: string;
  submitLabel: string;
  onSubmit: (nickname: string) => void;
};

export function NicknameForm({ nickname, submitLabel, onSubmit }: FormProps) {
  const [draft, setDraft] = useState(() => nickname ?? suggestNickname());
  const cleaned = cleanNickname(draft);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (cleaned) onSubmit(cleaned);
  }

  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        aria-label="닉네임"
        value={draft}
        maxLength={MAX_NICKNAME_LENGTH}
        autoComplete="off"
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.target.select()}
        className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <Button type="submit" className="h-11 px-4" disabled={!cleaned}>
        {submitLabel}
      </Button>
    </form>
  );
}

type MenuProps = { nickname: string; onChange: (nickname: string) => void; className: string; labelClassName: string };

export function NicknameMenu({ nickname, onChange, className, labelClassName }: MenuProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger title="닉네임 바꾸기" className={className}>
        <UserRound aria-hidden />
        <span className={labelClassName}>{nickname}</span>
        <span className="sr-only">닉네임 바꾸기</span>
      </Popover.Trigger>
      <Popover.Portal>
        {/* 좁은 화면의 메뉴(z-20)보다 위에 뜬다 */}
        <Popover.Positioner side="top" align="start" sideOffset={4} collisionPadding={16} className="z-30">
          <Popover.Popup className="w-80 max-w-[calc(100vw-2rem)] rounded-xl border bg-card p-4 shadow-lg outline-none">
            <Popover.Title className="font-semibold">닉네임 바꾸기</Popover.Title>
            <Popover.Description className="mt-1 mb-3 text-sm text-muted-foreground">다음 질문부터 바뀐 이름으로 남아요.</Popover.Description>
            <NicknameForm
              nickname={nickname}
              submitLabel="바꾸기"
              onSubmit={(name) => {
                onChange(name);
                setOpen(false);
              }}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
