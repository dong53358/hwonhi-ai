import { isRecord } from "./describe-span";
import { FieldName } from "./names";

/** 값 하나를 보여준다. 안에 값이 더 들어 있으면 JSON으로 펼친다. */
export function Value({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground">없음</span>;
  if (typeof value === "object") return <Json value={value} />;
  return <span className="wrap-anywhere whitespace-pre-wrap">{String(value)}</span>;
}

/** 이름과 값의 목록. 값이 묶음이 아니면 그대로 보여준다. */
export function ValueList({ value }: { value: unknown }) {
  if (!isRecord(value) || Object.keys(value).length === 0) return <Value value={value} />;
  return (
    <dl className="divide-y">
      {Object.entries(value).map(([key, item]) => (
        <div key={key} className="py-2 first:pt-0">
          <dt className="text-muted-foreground">
            <FieldName name={key} />
          </dt>
          <dd className="mt-0.5">
            <Value value={item} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Json({ value }: { value: unknown }) {
  return (
    // 키보드로도 스크롤할 수 있게 초점을 받는다
    <pre tabIndex={0} className="max-h-96 overflow-auto rounded-md bg-muted p-2.5 font-mono text-[0.8125rem] leading-relaxed [scrollbar-width:thin]">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}
