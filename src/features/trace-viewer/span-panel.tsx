import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDuration, formatTokens } from "@/shared/format";
import { stepLabel } from "@/shared/glossary";
import { KIND_LABELS } from "@/shared/labels";
import type { SpanRow } from "./build-timeline";
import { describeSpan, findChanges } from "./describe-span";
import { FieldName, StepName } from "./names";
import { Status } from "./status";
import { Json, Messages, Value, ValueList } from "./value-view";

const TABS = { summary: "요약", input: "받은 값", output: "내보낸 값", changes: "바뀐 값", raw: "원본" };
export type PanelTab = keyof typeof TABS;

type Props = {
  row: SpanRow;
  traceStartedAt: Date;
  /** 단계를 옮겨 다녀도 보던 탭을 유지하려고 바깥에서 관리한다 */
  tab: PanelTab;
  onTabChange: (tab: PanelTab) => void;
};

export function SpanPanel({ row, traceStartedAt, tab, onTabChange }: Props) {
  const { span, durationMs } = row;
  const changes = findChanges(span);
  return (
    <section aria-label={`${stepLabel(span.name) ?? span.name} 상세`} className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-base font-medium wrap-anywhere">
          <StepName name={span.name} />
        </h3>
        <span className="text-sm text-muted-foreground">{KIND_LABELS[span.kind]}</span>
      </div>
      <Tabs value={tab} onValueChange={(value) => onTabChange(value as PanelTab)} className="mt-3 gap-4">
        <TabsList className="w-full group-data-horizontal/tabs:h-10">
          {Object.entries(TABS).map(([value, label]) => (
            <TabsTrigger key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="summary">
          <p className="text-base leading-relaxed">{describeSpan(row)}</p>
          {span.error && <p className="mt-2 wrap-anywhere text-destructive">{span.error}</p>}
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
            <Fact label="상태">
              <Status status={span.status} />
            </Fact>
            <Fact label="걸린 시간">{durationMs === null ? "–" : formatDuration(durationMs)}</Fact>
            <Fact label="시작">질문하고 {formatDuration(Math.max(0, span.startedAt.getTime() - traceStartedAt.getTime()))} 뒤</Fact>
            {span.model && <Fact label="모델">{span.model}</Fact>}
            {span.inputTokens !== null && <Fact label="읽은 토큰">{formatTokens(span.inputTokens)}</Fact>}
            {span.outputTokens !== null && <Fact label="쓴 토큰">{formatTokens(span.outputTokens)}</Fact>}
          </dl>
        </TabsContent>

        <TabsContent value="input">
          {span.kind === "llm" ? <Messages value={span.input} /> : <ValueList value={span.input} />}
        </TabsContent>

        <TabsContent value="output">
          {span.status === "error" ? (
            <Empty>실패해서 내보낸 값이 없어요.</Empty>
          ) : span.status === "running" ? (
            <Empty>아직 실행하고 있어요.</Empty>
          ) : span.status === "canceled" && span.output === null ? (
            <Empty>중단해서 내보낸 값이 없어요.</Empty>
          ) : (
            <>
              {span.status === "canceled" && <Empty>중단할 때까지 쓴 글이에요.</Empty>}
              {span.status === "waiting" && <Empty>사용자에게 되물은 값이에요.</Empty>}
              <ValueList value={span.output} />
            </>
          )}
        </TabsContent>

        <TabsContent value="changes">
          {changes.length === 0 ? (
            <Empty>
              {span.kind === "node" ? "이 단계에서 바뀐 값이 없어요." : "공유 메모는 처리 단계만 바꿔요. 이 단계를 감싼 처리 단계를 확인해 보세요."}
            </Empty>
          ) : (
            <ul className="divide-y">
              {changes.map(({ key, before, after }) => (
                <li key={key} className="py-3 first:pt-0">
                  <h4 className="font-medium">
                    <FieldName name={key} />
                  </h4>
                  <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                    <dt className="text-muted-foreground">이전</dt>
                    <dd>
                      <Value value={before} />
                    </dd>
                    <dt className="text-muted-foreground">이후</dt>
                    <dd className="font-medium">
                      <Value value={after} />
                    </dd>
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="raw">
          <Json value={span} />
        </TabsContent>
      </Tabs>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{children}</dd>
    </>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="mb-3 text-muted-foreground last:mb-0">{children}</p>;
}
