import { ArrowUp } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { type Clarification, MAX_QUESTION_LENGTH } from "@/shared/chat";

type Props = {
  clarification: Clarification;
  /** 아직 답하지 않았으면 null */
  choice: string | null;
  onChoose: (choice: string) => void;
};

export function ClarifyCard({ clarification: { prompt, options }, choice, onChoose }: Props) {
  return (
    <section aria-label="되묻기" className="w-full max-w-sm rounded-xl border bg-card p-4">
      <h2 className="font-semibold wrap-anywhere">{prompt}</h2>
      {choice === null ? (
        <>
          <ul className="mt-3 flex flex-col gap-2">
            {options.map((option) => (
              <li key={option}>
                <Button
                  variant="outline"
                  className="h-auto min-h-11 w-full justify-start py-2 text-left text-base whitespace-normal wrap-anywhere"
                  onClick={() => onChoose(option)}
                >
                  {option}
                </Button>
              </li>
            ))}
          </ul>
          <OwnAnswer onChoose={onChoose} />
        </>
      ) : (
        <p className="mt-1 wrap-anywhere">
          <span className="text-muted-foreground">내 답: </span>
          {choice}
        </p>
      )}
    </section>
  );
}

/** 원하는 보기가 없을 때 쓰는 칸 */
function OwnAnswer({ onChoose }: Pick<Props, "onChoose">) {
  const [text, setText] = useState("");
  const answer = text.trim();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (answer) onChoose(answer);
  }

  return (
    <form
      onSubmit={submit}
      className="mt-2 flex items-center gap-1 rounded-lg border border-input p-1 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30"
    >
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={MAX_QUESTION_LENGTH}
        aria-label="직접 입력"
        placeholder="직접 입력"
        className="h-9 min-w-0 flex-1 bg-transparent px-2 text-base outline-none placeholder:text-muted-foreground"
      />
      <Button type="submit" aria-label="직접 쓴 답 보내기" className="size-9" disabled={!answer}>
        <ArrowUp className="size-4" />
      </Button>
    </form>
  );
}
