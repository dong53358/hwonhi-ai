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

const ROLES: Record<string, string> = { system: "지시문", human: "사용자", ai: "AI", tool: "도구 결과" };

/** AI에게 보낸 글. 줄바꿈이 많고 길어 JSON으로는 읽기 어렵다. */
export function Messages({ value }: { value: unknown }) {
  if (!Array.isArray(value)) return <Value value={value} />;
  return (
    <ol className="flex flex-col gap-3">
      {value.filter(isRecord).map(({ role, content, toolCalls }, index) => (
        <li key={index}>
          <h4 className="text-muted-foreground">{ROLES[String(role)] ?? String(role)}</h4>
          {/* 키보드로도 스크롤할 수 있게 초점을 받는다 */}
          <p tabIndex={0} className="mt-1 max-h-96 overflow-y-auto rounded-md bg-muted p-2.5 leading-relaxed wrap-anywhere whitespace-pre-wrap [scrollbar-width:thin]">
            {[content, Array.isArray(toolCalls) && toolCalls.map((call) => `부른 도구: ${call.name} ${JSON.stringify(call.args)}`).join("\n")].filter(Boolean).join("\n")}
          </p>
        </li>
      ))}
    </ol>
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
