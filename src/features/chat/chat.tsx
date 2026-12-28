"use client";

import { ArrowUp, ExternalLink } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { type ChatResult, MAX_QUESTION_LENGTH, type RefundApprovalRequest } from "@/shared/chat";
import { sendDecision, sendQuestion } from "./api";
import { ApprovalCard } from "./approval-card";

const EXAMPLES = [
  { question: "주문 1001 어디쯤 왔어요?", hint: "배송 위치 조회" },
  { question: "주문 1002 환불해 주세요", hint: "승인을 받고 환불" },
  { question: "주문 1003 환불해 주세요", hint: "기간이 지난 환불" },
  { question: "주문 9999 조회해 주세요", hint: "없는 주문" },
];

type Message = { id: string } & (
  | { type: "question" | "error"; text: string }
  | { type: "answer"; text: string; traceId: string }
  | { type: "approval"; approval: RefundApprovalRequest; decision: boolean | null }
);

function toMessage(result: ChatResult): Message {
  const id = crypto.randomUUID();
  return result.status === "waiting"
    ? { id, type: "approval", approval: result.approval, decision: null }
    : { id, type: "answer", text: result.answer, traceId: result.traceId };
}

export function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const threadId = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const waiting = messages.some((m) => m.type === "approval" && m.decision === null);

  useEffect(() => {
    if (messages.length > 0) bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, busy]);

  async function receive(request: Promise<ChatResult>, onError?: () => void) {
    setBusy(true);
    try {
      const message = toMessage(await request);
      setMessages((prev) => [...prev, message]);
    } catch (error) {
      onError?.();
      const text = error instanceof Error ? error.message : String(error);
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), type: "error", text }]);
    } finally {
      setBusy(false);
    }
  }

  function ask(text: string) {
    const question = text.trim();
    if (!question || busy || waiting) return;
    threadId.current ??= crypto.randomUUID();
    setDraft("");
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), type: "question", text: question }]);
    void receive(sendQuestion(threadId.current, question));
    input.current?.focus();
  }

  function decide(id: string, approved: boolean) {
    if (busy || !threadId.current) return;
    const setDecision = (decision: boolean | null) =>
      setMessages((prev) => prev.map((m) => (m.id === id && m.type === "approval" ? { ...m, decision } : m)));
    setDecision(approved);
    // 실패하면 다시 고를 수 있게 되돌린다
    void receive(sendDecision(threadId.current, approved), () => setDecision(null));
    input.current?.focus();
  }

  function reset() {
    threadId.current = null;
    setMessages([]);
    setDraft("");
    input.current?.focus();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    ask(draft);
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="mx-auto flex h-14 w-full max-w-2xl shrink-0 items-center justify-between px-4">
        <h1 className="text-lg font-semibold">훤히 상담</h1>
        {messages.length > 0 && (
          <Button variant="ghost" className="-mr-3 h-10 px-3" onClick={reset} disabled={busy}>
            새 대화
          </Button>
        )}
      </header>

      <main className="flex-1 overflow-y-auto [scrollbar-gutter:stable_both-edges] [scrollbar-width:thin]">
        {messages.length === 0 ? (
          <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-end px-4 pb-4">
            <h2 className="text-2xl font-semibold tracking-tight">무엇을 도와드릴까요?</h2>
            <p className="mt-1 text-muted-foreground">배송, 환불, 교환 규정을 물어보세요. 주문은 모두 가짜 데이터예요.</p>
            <ul className="mt-6 divide-y border-y">
              {EXAMPLES.map(({ question, hint }) => (
                <li key={question}>
                  <button
                    type="button"
                    onClick={() => ask(question)}
                    className="flex min-h-13 w-full cursor-pointer flex-wrap items-center justify-between gap-x-4 px-2 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="font-medium">{question}</span>
                    <span className="text-sm text-muted-foreground">{hint}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div role="log" aria-busy={busy} className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
            {messages.map((message) => (
              <MessageItem key={message.id} message={message} onDecide={(approved) => decide(message.id, approved)} />
            ))}
            {busy && <p className="text-muted-foreground motion-safe:animate-pulse">확인하고 있어요…</p>}
            <div ref={bottom} />
          </div>
        )}
      </main>

      <footer className="mx-auto w-full max-w-2xl shrink-0 px-4 pt-2 pb-4">
        {messages.length > 0 && !waiting && (
          <ul aria-label="예시 질문" className="-mx-1 mb-1 flex gap-1 overflow-x-auto p-1 [scrollbar-width:none]">
            {EXAMPLES.map(({ question }) => (
              <li key={question}>
                <Button variant="outline" className="h-9 px-2.5 text-[0.8125rem] font-normal" disabled={busy} onClick={() => ask(question)}>
                  {question}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={submit} className="flex items-center gap-2 rounded-xl border border-input bg-card p-1.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
          <input
            ref={input}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={MAX_QUESTION_LENGTH}
            aria-label="질문"
            placeholder={waiting ? "먼저 환불을 승인하거나 거절해 주세요" : "예: 환불 규정 알려주세요"}
            className="h-11 min-w-0 flex-1 bg-transparent px-2.5 text-base outline-none placeholder:text-muted-foreground"
          />
          <Button type="submit" aria-label="보내기" className="size-11" disabled={busy || waiting || !draft.trim()}>
            <ArrowUp className="size-5" />
          </Button>
        </form>
      </footer>
    </div>
  );
}

function MessageItem({ message, onDecide }: { message: Message; onDecide: (approved: boolean) => void }) {
  switch (message.type) {
    case "approval":
      return <ApprovalCard approval={message.approval} decision={message.decision} onDecide={onDecide} />;
    case "question":
      return (
        <p className="max-w-[85%] self-end rounded-xl bg-primary px-4 py-2.5 wrap-anywhere whitespace-pre-wrap text-primary-foreground">
          {message.text}
        </p>
      );
    case "error":
      return (
        <p role="alert" className="max-w-[85%] self-start rounded-xl border border-destructive/40 px-4 py-2.5 text-destructive">
          {message.text}
        </p>
      );
    case "answer":
      return (
        <div className="flex max-w-[85%] flex-col items-start self-start">
          <p className="rounded-xl bg-secondary px-4 py-2.5 leading-relaxed wrap-anywhere whitespace-pre-wrap">
            {message.text}
          </p>
          {/* 대화는 이 탭의 메모리에만 있어서 새 탭으로 연다 */}
          <a
            href={`/admin/traces/${message.traceId}`}
            target="_blank"
            className="inline-flex items-center gap-1 px-1 py-1.5 text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            실행 과정 보기
            <ExternalLink aria-label="새 탭" className="size-3.5" />
          </a>
        </div>
      );
  }
}
