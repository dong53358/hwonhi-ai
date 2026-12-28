import { Button } from "@/components/ui/button";
import type { Clarification } from "@/shared/chat";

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
          <p className="mt-3 text-sm text-muted-foreground">원하는 보기가 없으면 아래에 직접 써 주세요.</p>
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
