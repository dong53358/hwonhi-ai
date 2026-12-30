"use client";

import { ArrowUp, Square } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { TopBar } from "@/features/app-menu/top-bar";
import { type ChatListeners, type ChatResult, MAX_QUESTION_LENGTH, type Rewind, type Step } from "@/shared/chat";
import { AnswerItem } from "./answer-item";
import { QuestionLimitError, sendChoice, sendQuestion, sendStop } from "./api";
import { type ChatSession, createSession, openSession, trackSession } from "./chat-session";
import { ClarifyCard } from "./clarify-card";
import { appendText, type Message, toMessage } from "./messages";
import { MicButton } from "./mic-button";
import { savedNickname } from "./nickname";
import { pastThreads } from "./past-threads";
import { QuestionItem } from "./question-item";
import { isUsedUp, questionUsage, useQuestionUsage } from "./question-usage";
import { upsertStep } from "./steps";
import { StepsItem } from "./steps-item";
import { threadUrl, useThreadId } from "./thread-url";
import { UsageNotice } from "./usage-notice";
import { useVoiceInput } from "./voice-input";

const EXAMPLES = [
  { question: "오늘 날씨 어때?", hint: "지역을 되묻고 날씨 조회" },
  { question: "지금 극장에서 볼 만한 영화 알려줘", hint: "웹을 검색해서 답변" },
  { question: "노트북 추천해줘", hint: "용도를 되묻고, 검색해서 답변" },
  { question: "커피를 마셔도 졸린 이유가 뭐야?", hint: "검색 없이 바로 답변" },
];

/** missing은 없거나 이 방문자의 것이 아닌 대화 */
type Restore = { status: "loading" | "ready" | "missing" } | { status: "error"; text: string };

const restoreOf = (threadId: string | null): Restore => ({ status: threadId === null ? "ready" : "loading" });

export function Chat() {
  const threadId = useThreadId();
  const [shownId, setShownId] = useState(threadId);
  const [restore, setRestore] = useState(() => restoreOf(threadId));
  /** 지금 보는 대화. 다른 대화로 옮기면 통째로 바뀌어 떠난 대화의 답변이 섞이지 않는다. */
  const [session, setSession] = useState(() => createSession());
  const { id, messages, phase } = useSyncExternalStore(session.subscribe, session.get, session.get);
  const [draft, setDraft] = useState("");
  const busy = phase !== "idle";
  const input = useRef<HTMLTextAreaElement>(null);
  const voice = useVoiceInput(input, draft, setDraft);
  const cancelVoice = voice.cancel;
  const bottom = useRef<HTMLDivElement>(null);
  /** 맨 아래를 보고 있는지. 위로 올려 읽고 있으면 새 단계가 와도 끌어내리지 않는다. */
  const atBottom = useRef(true);

  const ready = restore.status === "ready";
  /** 되묻고 답을 기다리는 카드 */
  const pending = messages.find((m) => m.type === "clarify" && m.choice === null);
  const waiting = pending !== undefined;
  /** 새 질문을 할 수 없는지. 횟수를 다 써도 되물은 질문에는 답할 수 있다. */
  const usedUp = isUsedUp(useQuestionUsage());

  // 주소가 바뀌면 그 대화로 옮긴다. 떠난 대화의 답변은 그 session이 계속 받는다.
  if (threadId !== shownId) {
    setShownId(threadId);
    // 첫 질문을 보내 주소가 생긴 것이면 보던 대화 그대로다
    if (threadId === null || threadId !== id) {
      setSession(createSession());
      setRestore(restoreOf(threadId));
      setDraft("");
    }
  }

  useEffect(() => {
    if (threadId === null || restore.status !== "loading") return;
    let ignore = false;
    openSession(threadId).then(
      (opened) => {
        if (ignore) return;
        if (opened) setSession(opened);
        else void pastThreads.refresh();
        setRestore({ status: opened ? "ready" : "missing" });
      },
      (error: unknown) => {
        if (!ignore) setRestore({ status: "error", text: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => {
      ignore = true;
    };
  }, [threadId, restore.status]);

  useEffect(() => questionUsage.watch(), []);

  /** 답변을 받는 동안 다른 대화로 옮겼는지 확인할 때 쓴다 */
  const shownSession = useRef(session);
  useEffect(() => {
    shownSession.current = session;
  }, [session]);

  const previousId = useRef(threadId);
  useEffect(() => {
    if (previousId.current === threadId) return;
    previousId.current = threadId;
    atBottom.current = true;
    // 떠난 대화에서 하던 말이 새로 연 대화의 입력칸에 들어가지 않게 한다
    cancelVoice();
    // 새 대화를 누르면 바로 질문을 쓸 수 있게 한다
    if (threadId === null) input.current?.focus();
  }, [threadId, cancelVoice]);

  useEffect(() => {
    if (messages.length > 0 && atBottom.current) bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, busy]);

  /** 답변을 받아 session에 넣는다. 그사이 다른 대화로 옮겨도 끝까지 받는다. */
  async function receive(
    id: string,
    session: ChatSession,
    request: (listeners: ChatListeners) => Promise<ChatResult>,
    /** true를 돌려주면 화면을 이미 되돌린 것이라 에러를 보여주지 않는다 */
    onError?: (error: unknown) => boolean | void,
  ) {
    const stepsId = crypto.randomUUID();
    const answerId = crypto.randomUUID();
    const updateSteps = (update: (steps: Step[]) => Step[], running: boolean) =>
      session.updateMessages((prev) => prev.map((m) => (m.id === stepsId && m.type === "steps" ? { ...m, steps: update(m.steps), running } : m)));
    /** 끝났다고 표시한다. 한 단계도 시작하지 못했으면 보여줄 과정이 없다. */
    const finishSteps = () => {
      updateSteps((steps) => steps, false);
      session.updateMessages((prev) => prev.filter((m) => m.id !== stepsId || m.type !== "steps" || m.steps.length > 0));
    };
    const question = session.get().messages.findLast((m) => m.type === "question")?.text ?? "";
    session.set({ phase: "sending" });
    trackSession.start(id, session);
    atBottom.current = true;
    session.updateMessages((prev) => [...prev, { id: stepsId, type: "steps", steps: [], running: true, startedAt: Date.now() }]);
    try {
      const result = await request({
        onStep: (step) => {
          if (session.get().phase === "sending") {
            session.set({ phase: "running" });
            // 첫 단계가 시작했으면 서버가 이 질문을 센 뒤다
            void questionUsage.refresh();
          }
          // 답변이 아니라 도구를 부르며 덧붙인 말이었으면, 다음 단계로 넘어갈 때 지운다
          if (step.kind === "node" && step.status === "running") session.updateMessages((prev) => prev.filter((m) => m.id !== answerId));
          updateSteps((steps) => upsertStep(steps, step), true);
        },
        onText: (text) => session.updateMessages((prev) => appendText(prev, answerId, stepsId, text)),
      });
      finishSteps();
      session.set({ checkpointId: result.checkpointId });
      // 다 쓴 답변은 근거 번호를 다듬었으므로 받던 글을 통째로 바꾼다
      session.updateMessages((prev) => [...prev.filter((m) => m.id !== answerId), toMessage(answerId, result)]);
    } catch (error) {
      finishSteps();
      if (onError?.(error)) return;
      const text = error instanceof Error ? error.message : String(error);
      trackSession.fail(id, question, text);
      session.updateMessages((prev) => [...prev, { id: crypto.randomUUID(), type: "error", text }]);
    } finally {
      trackSession.end(id);
      session.set({ phase: "idle" });
      void pastThreads.finishAsked(id);
      void questionUsage.refresh();
    }
  }

  function stop() {
    const { id } = session.get();
    if (phase !== "running" || !id) return;
    session.set({ phase: "stopping" });
    // 요청이 실패하면 다시 누를 수 있게 한다
    sendStop(id).catch(() => {
      if (session.get().phase === "stopping") session.set({ phase: "running" });
    });
    // 버튼이 보내기로 바뀌어도 바로 다음 질문을 쓸 수 있게 한다
    input.current?.focus();
  }

  function ask(text: string) {
    const question = text.trim();
    if (!question || !ready || busy || (usedUp && !pending)) return;
    cancelVoice();
    setDraft("");
    // 되물었을 때 직접 쓴 글은 새 질문이 아니라 그 답이다
    if (pending) choose(pending.id, question);
    else send(question, messages);
  }

  /** 고친 질문과 그 뒤의 대화를 지우고, 그 질문을 하기 전으로 돌아가 다시 묻는다 */
  function resend(id: string, text: string) {
    const index = messages.findIndex((m) => m.id === id);
    const original = messages[index];
    if (busy || usedUp || original?.type !== "question") return;
    send(text, messages.slice(0, index), { checkpointId: original.before });
  }

  function send(question: string, history: Message[], rewind?: Rewind) {
    const previous = session.get();
    const checkpointId = rewind ? rewind.checkpointId : previous.checkpointId;
    const id = session.get().id ?? crypto.randomUUID();
    const next: Message[] = [...history, { id: crypto.randomUUID(), type: "question", text: question, before: checkpointId }];
    session.set({ id, messages: next, checkpointId });
    // 답변을 기다리다 새로고침해도 찾을 수 있게 보내기 전에 주소를 바꾼다
    if (threadId === null) window.history.replaceState(null, "", threadUrl(id));
    pastThreads.addAsked(id, next.find((m) => m.type === "question")?.text ?? question);
    // 횟수를 다 써서 받지 않은 질문이면 보내기 전의 대화로 되돌리고, 쓴 글을 입력칸에 돌려준다
    const undo = (error: unknown) => {
      if (!(error instanceof QuestionLimitError) || previous.messages.length === 0) return false;
      session.set({ messages: previous.messages, checkpointId: previous.checkpointId });
      if (shownSession.current === session) setDraft((draft) => draft || question);
      return true;
    };
    void receive(id, session, (listeners) => sendQuestion({ threadId: id, question, nickname: savedNickname.get(), rewind }, listeners), undo);
    input.current?.focus();
  }

  function choose(id: string, choice: string) {
    const { id: thread } = session.get();
    if (busy || !thread) return;
    const setChoice = (choice: string | null) =>
      session.updateMessages((prev) => prev.map((m) => (m.id === id && m.type === "clarify" ? { ...m, choice } : m)));
    setChoice(choice);
    // 실패하면 다시 고를 수 있게 되돌린다
    void receive(thread, session, (listeners) => sendChoice(thread, choice, listeners), () => setChoice(null));
    input.current?.focus();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    ask(draft);
  }

  function handleKeyDown(event: KeyboardEvent) {
    // 한글을 조합하는 중의 Enter는 글자를 확정하는 데 쓰인다
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    ask(draft);
  }

  return (
    <div className="flex h-dvh flex-col">
      <TopBar>
        <h1 className="text-lg font-semibold">채팅</h1>
      </TopBar>

      <main
        onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => {
          atBottom.current = scrollHeight - scrollTop - clientHeight < 80;
        }}
        className="flex-1 overflow-y-auto [scrollbar-gutter:stable_both-edges] [scrollbar-width:thin]">
        {restore.status === "loading" ? (
          // 금방 끝나면 문구가 깜빡이지 않게 조금 늦게 보여준다
          <p className="mx-auto max-w-2xl animate-in p-4 text-muted-foreground delay-500 fade-in fill-mode-backwards">
            대화를 불러오고 있어요…
          </p>
        ) : restore.status === "missing" ? (
          <div className="mx-auto max-w-2xl p-4">
            <h2 className="text-2xl font-semibold tracking-tight">대화를 찾을 수 없어요</h2>
            <p className="mt-2 text-muted-foreground">주소가 잘못되었거나, 삭제되었거나, 다른 브라우저에서 한 대화예요.</p>
            <Link href="/chat" className={buttonVariants({ className: "mt-4 h-10 px-3" })}>
              새 대화 시작하기
            </Link>
          </div>
        ) : restore.status === "error" ? (
          <div role="alert" className="mx-auto max-w-2xl p-4">
            <p className="text-destructive">{restore.text}</p>
            <div className="mt-3 flex gap-2">
              <Button className="h-10 px-3" onClick={() => setRestore({ status: "loading" })}>
                다시 불러오기
              </Button>
              <Link href="/chat" className={buttonVariants({ variant: "outline", className: "h-10 px-3" })}>
                새 대화
              </Link>
            </div>
          </div>
        ) : messages.length === 0 ? (
          <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-end px-4 pb-4">
            <h2 className="text-2xl font-semibold tracking-tight">무엇이 궁금하세요?</h2>
            <p className="mt-1 break-keep text-muted-foreground">질문을 판단하고, 웹을 찾아보고, 답을 쓰는 과정을 훤히 보여줘요.</p>
            <ul className="mt-6 divide-y border-y">
              {EXAMPLES.map(({ question, hint }) => (
                <li key={question}>
                  <button
                    type="button"
                    disabled={usedUp}
                    onClick={() => ask(question)}
                    className="flex min-h-13 w-full cursor-pointer flex-wrap items-center justify-between gap-x-4 px-2 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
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
                writing={messages[index + 1]?.type === "answer"}
                busy={busy}
                usedUp={usedUp}
                hasLaterQuestion={messages.slice(index + 1).some((m) => m.type === "question")}
                onChoose={(choice) => choose(message.id, choice)}
                onResend={(text) => resend(message.id, text)}
              />
            ))}
            <div ref={bottom} />
          </div>
        )}
      </main>

      <footer className="mx-auto w-full max-w-2xl shrink-0 px-4 pt-2 pb-4">
        {messages.length > 0 && !waiting && (
          <ul aria-label="예시 질문" className="-mx-1 mb-1 flex gap-1 overflow-x-auto p-1 [scrollbar-width:none]">
            {EXAMPLES.map(({ question }) => (
              <li key={question}>
                <Button variant="outline" className="h-9 px-2.5 text-[0.8125rem] font-normal" disabled={busy || usedUp} onClick={() => ask(question)}>
                  {question}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={submit} className="flex items-end gap-2 rounded-xl border border-input bg-card p-1.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
          <textarea
            ref={input}
            rows={1}
            value={draft}
            onChange={(event) => {
              // 듣는 중에 직접 고치면 고친 글을 남긴다
              cancelVoice();
              setDraft(event.target.value);
            }}
            onKeyDown={handleKeyDown}
            maxLength={MAX_QUESTION_LENGTH}
            disabled={!ready}
            aria-label="질문"
            placeholder={voice.listening ? "듣고 있어요…" : waiting ? "보기에 없으면 직접 써 주세요" : "무엇이든 물어보세요"}
            // 6줄까지 늘어나고, 더 길면 안에서 스크롤한다
            className="field-sizing-content max-h-41 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2.5 py-2.5 text-base leading-6 outline-none [scrollbar-width:thin] placeholder:text-muted-foreground"
          />
          <MicButton voice={voice} label="음성 입력" className="size-11" iconClassName="size-5" disabled={!ready} />
          {busy ? (
            <Button key="stop" type="button" aria-label="중단" className="size-11" disabled={phase !== "running"} onClick={stop}>
              <Square className="size-4 fill-current" />
            </Button>
          ) : (
            <Button key="send" type="submit" aria-label="보내기" className="size-11" disabled={!ready || !draft.trim() || (usedUp && !waiting)}>
              <ArrowUp className="size-5" />
            </Button>
          )}
        </form>
        {voice.error && (
          <p role="alert" className="mt-2 text-center text-sm break-keep text-destructive">
            {voice.error}
          </p>
        )}
        <UsageNotice />
        <p className="mt-2 text-center text-xs break-keep text-muted-foreground">
          AI는 틀릴 수 있어요. 이 사이트에서 대화는 본인과 운영자만 볼 수 있어요. 질문은 Google과 검색 서비스로 전송되고 Google 제품 개선에 쓰일 수 있으니 개인정보는 적지 마세요.{" "}
          {/* 쓰던 글을 잃지 않게 새 탭으로 연다 */}
          <Link href="/privacy" target="_blank" className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            개인정보처리방침
          </Link>
        </p>
      </footer>
    </div>
  );
}

type MessageItemProps = {
  message: Message;
  /** 과정 바로 아래에 답변이 나타났는지 */
  writing: boolean;
  busy: boolean;
  usedUp: boolean;
  hasLaterQuestion: boolean;
  onChoose: (choice: string) => void;
  onResend: (text: string) => void;
};

function MessageItem({ message, writing, busy, usedUp, hasLaterQuestion, onChoose, onResend }: MessageItemProps) {
  switch (message.type) {
    case "clarify":
      return <ClarifyCard clarification={message.clarification} choice={message.choice} onChoose={onChoose} />;
    case "steps":
      return <StepsItem steps={message.steps} running={message.running} writing={writing} startedAt={message.startedAt} />;
    case "question":
      return (
        <QuestionItem text={message.text} disabled={busy || usedUp} hasLaterQuestion={hasLaterQuestion} onResend={onResend} />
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
          weather={message.weather}
          weatherFailed={message.weatherFailed}
          pages={message.pages}
          stopped={message.stopped}
        />
      );
  }
}
