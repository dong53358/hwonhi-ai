"use client";

import { ArrowUp, ExternalLink } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { type ChatResult, MAX_QUESTION_LENGTH, type RefundApprovalRequest, type Rewind, type Turn } from "@/shared/chat";
import { loadConversation, sendDecision, sendQuestion } from "./api";
import { ApprovalCard } from "./approval-card";
import { savedNickname, useNickname } from "./nickname";
import { NicknameForm, NicknameMenu } from "./nickname-form";
import { pastThreads } from "./past-threads";
import { PastThreadsMenu } from "./past-threads-menu";
import { QuestionItem } from "./question-item";
import { savedThread } from "./saved-thread";

const EXAMPLES = [
  { question: "주문 1001 어디쯤 왔어요?", hint: "배송 위치 조회" },
  { question: "주문 1002 환불해 주세요", hint: "승인을 받고 환불" },
  { question: "주문 1003 환불해 주세요", hint: "기간이 지난 환불" },
  { question: "주문 9999 조회해 주세요", hint: "없는 주문" },
];

type Message = { id: string } & (
  // before: 이 질문을 하기 직전의 대화 상태. 질문을 고치면 여기로 돌아간다.
  | { type: "question"; text: string; before: string | null }
  | { type: "error"; text: string }
  | { type: "answer"; text: string; traceId: string }
  | { type: "approval"; approval: RefundApprovalRequest; decision: boolean | null }
);

function toMessage(result: ChatResult): Message {
  const id = crypto.randomUUID();
  return result.status === "waiting"
    ? { id, type: "approval", approval: result.approval, decision: null }
    : { id, type: "answer", text: result.answer, traceId: result.traceId };
}

/** 불러온 대화를 처음 주고받을 때와 같은 모양으로 바꾼다 */
function toMessages({ question, before, approval, approved, answer, traceId }: Turn): Message[] {
  const messages: Message[] = [{ id: crypto.randomUUID(), type: "question", text: question, before }];
  if (approval) messages.push({ id: crypto.randomUUID(), type: "approval", approval, decision: approved });
  if (answer !== null) messages.push({ id: crypto.randomUUID(), type: "answer", text: answer, traceId });
  return messages;
}

async function restoreConversation() {
  const id = savedThread.get();
  if (id === null) return null;
  const conversation = await loadConversation(id);
  // 다른 탭에서 이어 갔거나 답변을 받기 전에 떠났을 수 있어 목록도 맞춘다
  const { turns } = conversation;
  if (turns.length > 0) pastThreads.save({ id, title: turns[0].question, waiting: turns[turns.length - 1].answer === null });
  else pastThreads.remove(id);
  return { id, ...conversation };
}

/** 저장된 대화가 있는지는 브라우저만 안다. 서버가 그린 화면과 어긋나지 않게 확인할 때까지 loading으로 둔다. */
type Restore = { status: "loading" | "ready" } | { status: "error"; text: string };

export function Chat() {
  const [restore, setRestore] = useState<Restore>({ status: "loading" });
  const [restoreCount, setRestoreCount] = useState(0);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const nickname = useNickname();
  const threadId = useRef<string | null>(null);
  /** 마지막으로 성공한 답변까지의 대화 상태 */
  const checkpointId = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const ready = restore.status === "ready";
  const needsNickname = nickname === null;
  const waiting = messages.some((m) => m.type === "approval" && m.decision === null);

  useEffect(() => {
    let ignore = false;
    restoreConversation().then(
      (saved) => {
        if (ignore) return;
        if (saved) {
          threadId.current = saved.id;
          checkpointId.current = saved.checkpointId;
          setMessages(saved.turns.flatMap(toMessages));
        }
        setRestore({ status: "ready" });
      },
      (error: unknown) => {
        if (!ignore) setRestore({ status: "error", text: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => {
      ignore = true;
    };
  }, [restoreCount]);

  useEffect(() => {
    if (messages.length > 0) bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, busy, needsNickname]);

  /** 지난 대화 목록에 지금 대화를 남긴다 */
  function remember(id: string, history: Message[], { waiting, asked = false }: { waiting: boolean; asked?: boolean }) {
    const first = history.find((m) => m.type === "question");
    if (!first) return;
    const thread = { id, title: first.text, waiting };
    if (asked) pastThreads.saveAsked(thread);
    else pastThreads.save(thread);
  }

  async function receive(id: string, history: Message[], request: Promise<ChatResult>, onError?: () => void) {
    setBusy(true);
    try {
      const result = await request;
      checkpointId.current = result.checkpointId;
      remember(id, history, { waiting: result.status === "waiting" });
      const message = toMessage(result);
      setMessages((prev) => [...prev, message]);
    } catch (error) {
      onError?.();
      const text = error instanceof Error ? error.message : String(error);
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), type: "error", text }]);
    } finally {
      setBusy(false);
    }
  }

  function start(name: string) {
    // 질문 칸이 그려진 뒤에 초점을 옮긴다
    flushSync(() => savedNickname.set(name));
    input.current?.focus();
  }

  function ask(text: string) {
    const question = text.trim();
    if (!question || !ready || busy || waiting) return;
    setDraft("");
    send(question, messages);
  }

  /** 고친 질문과 그 뒤의 대화를 지우고, 그 질문을 하기 전으로 돌아가 다시 묻는다 */
  function resend(id: string, text: string) {
    const index = messages.findIndex((m) => m.id === id);
    const original = messages[index];
    if (busy || original?.type !== "question") return;
    checkpointId.current = original.before;
    send(text, messages.slice(0, index), { checkpointId: original.before });
  }

  function send(question: string, history: Message[], rewind?: Rewind) {
    if (!nickname) return;
    const id = (threadId.current ??= crypto.randomUUID());
    // 답변을 기다리다 새로고침해도 찾을 수 있게 보내기 전에 저장한다
    savedThread.set(id);
    const next: Message[] = [...history, { id: crypto.randomUUID(), type: "question", text: question, before: checkpointId.current }];
    setMessages(next);
    remember(id, next, { waiting: false, asked: true });
    void receive(id, next, sendQuestion(id, question, nickname, rewind));
    input.current?.focus();
  }

  function decide(id: string, approved: boolean) {
    if (busy || !threadId.current) return;
    const setDecision = (decision: boolean | null) =>
      setMessages((prev) => prev.map((m) => (m.id === id && m.type === "approval" ? { ...m, decision } : m)));
    setDecision(approved);
    // 실패하면 다시 고를 수 있게 되돌린다
    void receive(threadId.current, messages, sendDecision(threadId.current, approved), () => setDecision(null));
    input.current?.focus();
  }

  function retryRestore() {
    setRestore({ status: "loading" });
    setRestoreCount((count) => count + 1);
  }

  function openThread(id: string) {
    savedThread.set(id);
    setMessages([]);
    setDraft("");
    retryRestore();
  }

  function reset() {
    savedThread.clear();
    threadId.current = null;
    checkpointId.current = null;
    setRestore({ status: "ready" });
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
      <header className="mx-auto flex h-14 w-full max-w-2xl shrink-0 items-center justify-between gap-2 px-4">
        <div className="flex shrink-0 items-baseline gap-2">
          <Link href="/" className="py-1 text-lg font-semibold hover:underline">
            훤히
          </Link>
          <h1 className="text-muted-foreground">상담</h1>
        </div>
        {!needsNickname && (
          <div className="-mr-3 flex min-w-0">
            {nickname && <NicknameMenu nickname={nickname} onChange={savedNickname.set} />}
            {messages.length > 0 && (
              <Button variant="ghost" className="h-10 px-3" onClick={reset} disabled={busy}>
                새 대화
              </Button>
            )}
            <PastThreadsMenu disabled={busy} onOpenThread={openThread} isCurrent={(id) => id === savedThread.get()} />
          </div>
        )}
      </header>

      <main className="flex-1 overflow-y-auto [scrollbar-gutter:stable_both-edges] [scrollbar-width:thin]">
        {needsNickname ? (
          <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center px-4 pb-14">
            <h2 className="text-2xl font-semibold tracking-tight">어떤 이름으로 상담할까요?</h2>
            <p className="mt-1 mb-6 break-keep text-muted-foreground">
              관리자 화면에서 누구의 대화인지 알아보는 이름이에요. 그대로 시작해도 돼요.
            </p>
            <NicknameForm submitLabel="상담 시작" onSubmit={start} />
          </div>
        ) : restore.status === "loading" ? (
          // 금방 끝나면 문구가 깜빡이지 않게 조금 늦게 보여준다
          <p className="mx-auto max-w-2xl animate-in p-4 text-muted-foreground delay-500 fade-in fill-mode-backwards">
            대화를 불러오고 있어요…
          </p>
        ) : restore.status === "error" ? (
          <div role="alert" className="mx-auto max-w-2xl p-4">
            <p className="text-destructive">{restore.text}</p>
            <div className="mt-3 flex gap-2">
              <Button className="h-10 px-3" onClick={retryRestore}>
                다시 불러오기
              </Button>
              <Button variant="outline" className="h-10 px-3" onClick={reset}>
                새 대화
              </Button>
            </div>
          </div>
        ) : messages.length === 0 ? (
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
            {messages.map((message, index) => (
              <MessageItem
                key={message.id}
                message={message}
                busy={busy}
                hasLaterQuestion={messages.slice(index + 1).some((m) => m.type === "question")}
                onDecide={(approved) => decide(message.id, approved)}
                onResend={(text) => resend(message.id, text)}
              />
            ))}
            {busy && <p className="text-muted-foreground motion-safe:animate-pulse">확인하고 있어요…</p>}
            <div ref={bottom} />
          </div>
        )}
      </main>

      {!needsNickname && (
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
              disabled={!ready}
              aria-label="질문"
              placeholder={waiting ? "먼저 환불을 승인하거나 거절해 주세요" : "예: 환불 규정 알려주세요"}
              className="h-11 min-w-0 flex-1 bg-transparent px-2.5 text-base outline-none placeholder:text-muted-foreground"
            />
            <Button type="submit" aria-label="보내기" className="size-11" disabled={!ready || busy || waiting || !draft.trim()}>
              <ArrowUp className="size-5" />
            </Button>
          </form>
        </footer>
      )}
    </div>
  );
}

type MessageItemProps = {
  message: Message;
  busy: boolean;
  hasLaterQuestion: boolean;
  onDecide: (approved: boolean) => void;
  onResend: (text: string) => void;
};

function MessageItem({ message, busy, hasLaterQuestion, onDecide, onResend }: MessageItemProps) {
  switch (message.type) {
    case "approval":
      return <ApprovalCard approval={message.approval} decision={message.decision} onDecide={onDecide} />;
    case "question":
      return (
        <QuestionItem text={message.text} disabled={busy} hasLaterQuestion={hasLaterQuestion} onResend={onResend} />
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
          {/* 상담과 실행 과정을 나란히 볼 수 있게 새 탭으로 연다 */}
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
