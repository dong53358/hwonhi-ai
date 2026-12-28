import { fieldLabel, stepLabel } from "@/shared/glossary";

/** 우리말 이름을 크게, 코드 이름을 옆에 작게 쓴다. 용어표에 없으면 코드 이름만 쓴다. */
function Name({ label, code }: { label: string | null; code: string }) {
  if (!label) return <span className="font-mono">{code}</span>;
  return (
    <>
      {label} <span className="font-mono text-xs font-normal text-muted-foreground">{code}</span>
    </>
  );
}

export const StepName = ({ name }: { name: string }) => <Name label={stepLabel(name)} code={name} />;
export const FieldName = ({ name }: { name: string }) => <Name label={fieldLabel(name)} code={name} />;
