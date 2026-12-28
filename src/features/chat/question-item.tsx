import { Pencil } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { MAX_QUESTION_LENGTH } from "@/shared/chat";

type Props = {
  text: string;
  disabled: boolean;
  /** 고치면 지워질 다음 질문이 있는지 */
  hasLaterQuestion: boolean;
  onResend: (text: string) => void;
};

export function QuestionItem({ text, disabled, hasLaterQuestion, onResend }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);

  if (draft === null) {
    return (
      <div className="flex max-w-[85%] flex-col items-end self-end">
        <p className="rounded-xl bg-primary px-4 py-2.5 wrap-anywhere whitespace-pre-wrap text-primary-foreground">{text}</p>
        <button
          ref={editButton}
          type="button"
          disabled={disabled}
          onClick={() => setDraft(text)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-sm px-1 py-1.5 text-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
        >
          <Pencil aria-hidden className="size-3.5" />
          수정
        </button>
      </div>
    );
  }

  const canSend = !disabled && draft.trim() !== "";

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (canSend) onResend(draft!.trim());
  }

  function cancel() {
    // 수정 버튼이 다시 그려진 뒤에 초점을 돌려준다
    flushSync(() => setDraft(null));
    editButton.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent) {
    // 한글을 조합하는 중의 Enter와 Esc는 글자를 확정하거나 취소하는 데 쓰인다
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    } else if (event.key === "Escape") {
      cancel();
    }
  }

  return (
    <form onSubmit={submit} className="w-full self-end rounded-xl border sm:max-w-[85%] border-input bg-card p-2">
      <textarea
        autoFocus
        aria-label="질문 수정"
        value={draft}
        maxLength={MAX_QUESTION_LENGTH}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.target.setSelectionRange(text.length, text.length)}
        onKeyDown={handleKeyDown}
        className="field-sizing-content max-h-40 min-h-11 w-full resize-none rounded-lg bg-transparent px-2.5 py-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
        {hasLaterQuestion && (
          <p className="mr-auto px-2.5 text-sm text-muted-foreground">이 뒤의 대화는 지워져요.</p>
        )}
        <Button type="button" variant="ghost" className="h-10 px-3" onClick={cancel}>
          취소
        </Button>
        <Button type="submit" className="h-10 px-3" disabled={!canSend}>
          다시 보내기
        </Button>
      </div>
    </form>
  );
}
