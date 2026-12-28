"use client";

import { ArrowUp, Square } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { type ChatListeners, type ChatResult, type Clarification, type Grounds, MAX_QUESTION_LENGTH, type Rewind, type Step, type Turn } from "@/shared/chat";
import { AnswerItem } from "./answer-item";
import { loadConversation, sendChoice, sendQuestion, sendStop } from "./api";
import { ClarifyCard } from "./clarify-card";
import { savedNickname, useNickname } from "./nickname";
import { NicknameForm, NicknameMenu } from "./nickname-form";
import { pastThreads } from "./past-threads";
import { PastThreadsMenu } from "./past-threads-menu";
import { QuestionItem } from "./question-item";
import { savedThread } from "./saved-thread";
import { splitAtWait, upsertStep } from "./steps";
import { StepsItem } from "./steps-item";

const EXAMPLES = [
  { question: "이번 주말 서울에서 볼 만한 전시 알려줘", hint: "웹을 검색해서 답변" },
  { question: "노트북 추천해줘", hint: "용도를 되묻고 답변" },
  { question: "HTTP와 HTTPS는 뭐가 달라?", hint: "검색 없이 바로 답변" },
];

type Message = { id: string } & (
  // before: 이 질문을 하기 직전의 대화 상태. 질문을 고치면 여기로 돌아간다.
  | { type: "question"; text: string; before: string | null }
  | { type: "steps"; steps: Step[]; running: boolean }
  | { type: "error"; text: string }
  // 쓰는 중이거나 끝까지 받지 못한 답변은 traceId가 null이다
  | ({ type: "answer"; text: string; traceId: string | null; stopped: boolean } & Grounds)
  | { type: "clarify"; clarification: Clarification; choice: string | null }
);

/**
 * 보내고 첫 소식을 기다리는 sending, 답을 만드는 running, 중단을 요청한 stopping.
 * 서버가 질문을 받기 전에는 중단할 것이 없으므로 running일 때만 중단할 수 있다.
 */
type Phase = "idle" | "sending" | "running" | "stopping";

function toMessage(id: string, result: ChatResult): Message {
  if (result.status === "waiting") return { id, type: "clarify", clarification: result.clarification, choice: null };
  const { status, answer, traceId, sources, searchFailed } = result;
  return { id, type: "answer", text: answer, traceId, sources, searchFailed, stopped: status === "canceled" };
}

/** 새로 온 글자를 쓰는 중인 답변에 이어 붙인다 */
function appendText(messages: Message[], id: string, stepsId: string, text: string): Message[] {
  if (messages.some((m) => m.id === id)) return messages.map((m) => (m.id === id && m.type === "answer" ? { ...m, text: m.text + text } : m));
  // 검색 실패 안내는 답변 위에 있어서, 다 쓴 뒤에 나타나면 읽던 글이 밀려난다
  const searchFailed = messages.some((m) => m.id === stepsId && m.type === "steps" && m.steps.some((s) => s.name === "webSearch" && s.status === "error"));
  return [...messages, { id, type: "answer", text, traceId: null, sources: null, searchFailed, stopped: false }];
}

/** 불러온 대화를 처음 주고받을 때와 같은 모양으로 바꾼다 */
function toMessages(turn: Turn, steps: Step[] = []): Message[] {
  const { question, before, clarification, choice, answer, traceId, sources, searchFailed, stopped = false } = turn;
  const [asking, answering] = splitAtWait(steps);
  const stepsMessage = (own: Step[]): Message[] =>
    own.length > 0 ? [{ id: crypto.randomUUID(), type: "steps", steps: own, running: false }] : [];
  const messages: Message[] = [{ id: crypto.randomUUID(), type: "question", text: question, before }];
  messages.push(...stepsMessage(asking));
  if (clarification) messages.push({ id: crypto.randomUUID(), type: "clarify", clarification, choice });
  messages.push(...stepsMessage(answering));
  if (answer !== null) messages.push({ id: crypto.randomUUID(), type: "answer", text: answer, traceId, sources, searchFailed, stopped });
  return messages;
}

async function restoreConversation() {
  const id = savedThread.get();
  if (id === null) return null;
  const conversation = await loadConversation(id);
  if (!conversation) {
    // 이 대화에는 더 질문할 수 없으므로 새 대화로 시작한다
    pastThreads.remove(id);
    savedThread.clear();
    return null;
  }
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
  const [phase, setPhase] = useState<Phase>("idle");
  const busy = phase !== "idle";
  const nickname = useNickname();
  const threadId = useRef<string | null>(null);
  /** 마지막으로 성공한 답변까지의 대화 상태 */
  const checkpointId = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  /** 맨 아래를 보고 있는지. 위로 올려 읽고 있으면 새 단계가 와도 끌어내리지 않는다. */
  const atBottom = useRef(true);

  const ready = restore.status === "ready";
  const needsNickname = nickname === null;
  /** 되묻고 답을 기다리는 카드 */
  const pending = messages.find((m) => m.type === "clarify" && m.choice === null);
  const waiting = pending !== undefined;

  useEffect(() => {
    let ignore = false;
    restoreConversation().then(
      (saved) => {
        if (ignore) return;
        // 열지 못했으면 앞에서 보던 대화에 질문이 이어지지 않게 비운다
        threadId.current = saved?.id ?? null;
        checkpointId.current = saved?.checkpointId ?? null;
        if (saved) {
          setMessages(saved.turns.flatMap((turn) => toMessages(turn, saved.steps[turn.traceId])));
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
    if (messages.length > 0 && atBottom.current) bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, busy, needsNickname]);

  /** 지난 대화 목록에 지금 대화를 남긴다 */
  function remember(id: string, history: Message[], { waiting, asked = false }: { waiting: boolean; asked?: boolean }) {
    const first = history.find((m) => m.type === "question");
    if (!first) return;
    const thread = { id, title: first.text, waiting };
    if (asked) pastThreads.saveAsked(thread);
    else pastThreads.save(thread);
  }

  async function receive(
    id: string,
    history: Message[],
    request: (listeners: ChatListeners) => Promise<ChatResult>,
    onError?: () => void,
  ) {
    const stepsId = crypto.randomUUID();
    const answerId = crypto.randomUUID();
    const updateSteps = (update: (steps: Step[]) => Step[], running: boolean) =>
      setMessages((prev) => prev.map((m) => (m.id === stepsId && m.type === "steps" ? { ...m, steps: update(m.steps), running } : m)));
    /** 끝났다고 표시한다. 한 단계도 시작하지 못했으면 보여줄 과정이 없다. */
    const finishSteps = () => {
      updateSteps((steps) => steps, false);
      setMessages((prev) => prev.filter((m) => m.id !== stepsId || m.type !== "steps" || m.steps.length > 0));
    };
    setPhase("sending");
    atBottom.current = true;
    setMessages((prev) => [...prev, { id: stepsId, type: "steps", steps: [], running: true }]);
    try {
      const result = await request({
        onStep: (step) => {
          setPhase((prev) => (prev === "sending" ? "running" : prev));
          updateSteps((steps) => upsertStep(steps, step), true);
        },
        onText: (text) => setMessages((prev) => appendText(prev, answerId, stepsId, text)),
      });
      finishSteps();
      checkpointId.current = result.checkpointId;
      remember(id, history, { waiting: result.status === "waiting" });
      // 다 쓴 답변은 근거 번호를 다듬었으므로 받던 글을 통째로 바꾼다
      setMessages((prev) => [...prev.filter((m) => m.id !== answerId), toMessage(answerId, result)]);
    } catch (error) {
      finishSteps();
      onError?.();
      const text = error instanceof Error ? error.message : String(error);
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), type: "error", text }]);
    } finally {
      setPhase("idle");
    }
  }

  function stop() {
    if (phase !== "running" || !threadId.current) return;
    setPhase("stopping");
    // 요청이 실패하면 다시 누를 수 있게 한다
    sendStop(threadId.current).catch(() => setPhase((prev) => (prev === "stopping" ? "running" : prev)));
    // 버튼이 보내기로 바뀌어도 바로 다음 질문을 쓸 수 있게 한다
    input.current?.focus();
  }

  function start(name: string) {
    // 질문 칸이 그려진 뒤에 초점을 옮긴다
    flushSync(() => savedNickname.set(name));
    input.current?.focus();
  }

  function ask(text: string) {
    const question = text.trim();
    if (!question || !ready || busy) return;
    setDraft("");
    // 되물었을 때 직접 쓴 글은 새 질문이 아니라 그 답이다
    if (pending) choose(pending.id, question);
    else send(question, messages);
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
    void receive(id, next, (listeners) => sendQuestion({ threadId: id, question, nickname, rewind }, listeners));
    input.current?.focus();
  }

  function choose(id: string, choice: string) {
    const thread = threadId.current;
    if (busy || !thread) return;
    const setChoice = (choice: string | null) =>
      setMessages((prev) => prev.map((m) => (m.id === id && m.type === "clarify" ? { ...m, choice } : m)));
    setChoice(choice);
    // 실패하면 다시 고를 수 있게 되돌린다
    void receive(thread, messages, (listeners) => sendChoice(thread, choice, listeners), () => setChoice(null));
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
          <h1 className="text-muted-foreground">채팅</h1>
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

      <main
        onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => {
          atBottom.current = scrollHeight - scrollTop - clientHeight < 80;
        }}
        className="flex-1 overflow-y-auto [scrollbar-gutter:stable_both-edges] [scrollbar-width:thin]">
        {needsNickname ? (
          <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center px-4 pb-14">
            <h2 className="text-2xl font-semibold tracking-tight">어떤 이름으로 대화할까요?</h2>
            <p className="mt-1 mb-6 break-keep text-muted-foreground">
              관리자 화면에서 누구의 대화인지 알아보는 이름이에요. 그대로 시작해도 돼요.
            </p>
            <NicknameForm submitLabel="대화 시작" onSubmit={start} />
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
            <h2 className="text-2xl font-semibold tracking-tight">무엇이 궁금하세요?</h2>
            <p className="mt-1 text-muted-foreground">필요하면 웹을 찾아보고 답해요. 답을 만든 과정도 훤히 볼 수 있어요.</p>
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
                onChoose={(choice) => choose(message.id, choice)}
                onResend={(text) => resend(message.id, text)}
              />
            ))}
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
              placeholder={waiting ? "보기에 없으면 직접 써 주세요" : "무엇이든 물어보세요"}
              className="h-11 min-w-0 flex-1 bg-transparent px-2.5 text-base outline-none placeholder:text-muted-foreground"
            />
            {busy ? (
              <Button key="stop" type="button" aria-label="중단" className="size-11" disabled={phase !== "running"} onClick={stop}>
                <Square className="size-4 fill-current" />
              </Button>
            ) : (
              <Button key="send" type="submit" aria-label="보내기" className="size-11" disabled={!ready || !draft.trim()}>
                <ArrowUp className="size-5" />
              </Button>
            )}
          </form>
          <p className="mt-2 text-center text-xs break-keep text-muted-foreground">
            AI는 틀릴 수 있어요. 이 사이트에서 대화는 본인과 운영자만 볼 수 있어요. 질문은 Google과 검색 서비스로 전송되고 Google 제품 개선에 쓰일 수 있어요.
          </p>
        </footer>
      )}
    </div>
  );
}

type MessageItemProps = {
  message: Message;
  busy: boolean;
  hasLaterQuestion: boolean;
  onChoose: (choice: string) => void;
  onResend: (text: string) => void;
};

function MessageItem({ message, busy, hasLaterQuestion, onChoose, onResend }: MessageItemProps) {
  switch (message.type) {
    case "clarify":
      return <ClarifyCard clarification={message.clarification} choice={message.choice} onChoose={onChoose} />;
    case "steps":
      return <StepsItem steps={message.steps} running={message.running} />;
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
        <AnswerItem
          text={message.text}
          traceId={message.traceId}
          sources={message.sources}
          searchFailed={message.searchFailed}
          stopped={message.stopped}
        />
      );
  }
}
