import { Ban, Check, ChevronDown, CornerDownRight, Hourglass, LoaderCircle, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { Step } from "@/shared/chat";
import { formatDuration } from "@/shared/format";
import { stepLabel } from "@/shared/glossary";
import { describeRunning, runningSteps, summarizeSteps } from "./steps";

type Props = {
  steps: Step[];
  running: boolean;
  /** 답변 글자가 오고 있는지 */
  writing: boolean;
  startedAt: number;
};

/** 답을 만드는 과정. 접으면 지금 하는 일 한 줄만, 펼치면 거쳐 간 노드와 도구를 모두 보여준다. */
export function StepsItem({ steps, running, writing, startedAt }: Props) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <section aria-label="답을 만든 과정" className="w-full self-start">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
        className="flex min-h-9 max-w-full cursor-pointer items-center gap-2 rounded-sm px-1 text-left text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {running && <LoaderCircle aria-hidden className="size-4 shrink-0 text-primary motion-safe:animate-spin" />}
        <span className="min-w-0 break-keep wrap-anywhere">
          {running ? describeRunning(steps, writing) : summarizeSteps(steps)}
          {running && <RunningNames steps={steps} />}
        </span>
        {running && <Elapsed since={startedAt} />}
        <ChevronDown aria-hidden className={`size-4 shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>
      <ol id={listId} hidden={!open} className="mt-1 ml-1 border-l pl-3">
        {steps.map((step) => (
          <StepRow key={step.id} step={step} />
        ))}
        {steps.length === 0 && <li className="py-1 text-sm text-muted-foreground">첫 단계를 기다리고 있어요.</li>}
      </ol>
    </section>
  );
}

/** 지금 타고 있는 노드와 그 안에서 부르는 도구의 코드 이름. 함께 부르는 도구는 +로 잇는다. */
function RunningNames({ steps }: { steps: Step[] }) {
  const running = runningSteps(steps);
  if (running.length === 0) return null;
  const names = (node: boolean) => running.filter((s) => (s.kind === "node") === node).map((s) => s.name).join(" + ");
  return <span className="ml-2 font-mono text-xs">{[names(true), names(false)].filter(Boolean).join(" → ")}</span>;
}

function Elapsed({ since }: { since: number }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - since) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [since]);
  // 1초마다 바뀌므로 화면 낭독기에는 읽어 주지 않는다
  return seconds > 0 ? (
    <span aria-hidden className="shrink-0 text-sm tabular-nums">
      {seconds}초
    </span>
  ) : null;
}

const ICONS = {
  running: { icon: LoaderCircle, className: "text-primary motion-safe:animate-spin", label: "실행 중" },
  waiting: { icon: Hourglass, className: "text-waiting-foreground", label: "응답 대기" },
  success: { icon: Check, className: "text-primary", label: "완료" },
  error: { icon: X, className: "text-destructive", label: "실패" },
  canceled: { icon: Ban, className: "text-muted-foreground", label: "중단함" },
};

const KINDS = { node: "노드", tool: "도구", llm: "AI" };

function StepRow({ step }: { step: Step }) {
  const { kind, name, status, detail, sources, pages, startedAt, endedAt } = step;
  const { icon: Icon, className, label } = ICONS[status];
  return (
    <li className={`flex gap-2 py-1 text-sm ${kind === "node" ? "" : "pl-5"}`}>
      {kind !== "node" && <CornerDownRight aria-hidden className="mt-0.75 size-3.5 shrink-0 text-muted-foreground" />}
      <Icon aria-label={label} className={`mt-0.5 size-4 shrink-0 ${className}`} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className={kind === "node" ? "font-medium" : ""}>{stepLabel(name) ?? name}</span>
          <span className="font-mono text-xs text-muted-foreground">{name}</span>
          <span className="text-xs text-muted-foreground">{KINDS[kind]}</span>
          {status === "error" && <span className="text-destructive">실패</span>}
          {status === "canceled" && <span className="text-muted-foreground">중단함</span>}
        </p>
        {detail && <p className="wrap-anywhere text-muted-foreground">{name === "webSearch" ? `“${detail}”` : detail}</p>}
        {sources && (
          <ul className="text-muted-foreground">
            {sources.map(({ title, url }) => (
              <li key={url} className="truncate">
                <a href={url} target="_blank" rel="noreferrer" className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                  {title}
                </a>
              </li>
            ))}
            {sources.length === 0 && <li>찾은 문서가 없어요.</li>}
          </ul>
        )}
        {pages && (
          <ul className="text-muted-foreground">
            {pages.map(({ title, url, result }) => (
              <li key={url} className="flex min-w-0 gap-1.5">
                <a href={url} target="_blank" rel="noreferrer" className="truncate rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                  {title}
                </a>
                {result === "failed" && <span className="shrink-0 text-destructive">열지 못함</span>}
                {result === "cut" && <span className="shrink-0">앞부분만 읽음</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <span className="shrink-0 text-muted-foreground tabular-nums">{endedAt === null ? "" : formatDuration(endedAt - startedAt)}</span>
    </li>
  );
}
