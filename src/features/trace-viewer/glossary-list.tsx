import { TERMS } from "@/shared/glossary";

export function GlossaryList() {
  return (
    <details className="mt-10 border-t pt-4">
      <summary className="w-fit cursor-pointer rounded-sm py-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
        용어 설명
      </summary>
      <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[auto_1fr]">
        {TERMS.map(({ term, original, meaning }) => (
          <div key={term} className="sm:contents">
            <dt>
              <span className="font-medium">{term}</span> <span className="text-sm text-muted-foreground">{original}</span>
            </dt>
            <dd className="text-muted-foreground">{meaning}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
