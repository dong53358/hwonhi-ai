import { formatDateTime } from "@/shared/format";
import { usePastThreads } from "./past-threads";

type Props = {
  disabled: boolean;
  /** 지금 보고 있는 대화. 채팅 화면이 아니면 null이다. */
  currentId: string | null;
  onSelect: (id: string) => void;
};

export function PastThreadsList({ disabled, currentId, onSelect }: Props) {
  const threads = usePastThreads();
  // 목록은 브라우저만 안다. 확인하기 전에 비었다고 하면 문구가 깜빡인다.
  if (!threads) return null;
  if (threads.length === 0) return <p className="px-3 py-2 text-sm text-muted-foreground">아직 지난 대화가 없어요.</p>;
  return (
    <ul className="flex flex-col gap-0.5">
      {threads.map(({ id, title, askedAt, waiting }) => (
        <li key={id}>
          <button
            type="button"
            title={title}
            disabled={disabled}
            aria-current={id === currentId ? "true" : undefined}
            onClick={() => onSelect(id)}
            className="flex w-full cursor-pointer flex-col rounded-lg px-3 py-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 aria-current:bg-secondary"
          >
            <span className="w-full truncate text-[0.9375rem]">{title}</span>
            <span className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
              {formatDateTime(new Date(askedAt))}
              {waiting && <span className="rounded-md bg-waiting px-1.5 text-waiting-foreground">응답 대기</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
