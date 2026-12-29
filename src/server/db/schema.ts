import { boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** 사용자가 중단하면 trace와 하던 단계가 canceled가 된다. 답을 기다리던 질문을 고쳐 다시 보내면 원래 trace만 canceled가 된다. */
export const RUN_STATUSES = ["running", "waiting", "success", "error", "canceled"] as const;
export const SPAN_KINDS = ["node", "tool", "branch", "llm"] as const;

/**
 * 대화방의 주인. 추적 저장은 실패해도 되는 기록이라 traces와 따로 둔다.
 * 여기에 없는 대화방의 기록은 관리자 말고는 아무도 볼 수 없다.
 */
export const threads = pgTable(
  "threads",
  {
    id: text().primaryKey(),
    /** 처음 질문한 브라우저의 쿠키 값. 아는 사람이 곧 주인이므로 API 응답에 넣지 않는다. */
    visitorId: uuid("visitor_id").notNull(),
    /** 대화의 첫 질문 */
    title: text("title").notNull(),
    lastAskedAt: timestamp("last_asked_at", { withTimezone: true }).notNull().defaultNow(),
    /** 되물은 질문이 답을 기다리는지 */
    waiting: boolean("waiting").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("threads_visitor_id_idx").on(t.visitorId)],
);

/** 처리 중인 대화방. 끝나면 지우고, 서버가 죽어 남은 줄은 만료되면 없는 것으로 본다. */
export const threadRuns = pgTable("thread_runs", {
  threadId: text("thread_id").primaryKey(),
  /** 만료된 뒤 다른 실행이 차지했는지 구분한다 */
  runId: uuid("run_id").notNull(),
  stopRequested: boolean("stop_requested").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/** 방문자가 하루에 질문한 횟수. 사이트 전체 횟수는 그날의 줄을 모두 더한 값이다. */
export const questionUsage = pgTable(
  "question_usage",
  {
    /** 한국 시간의 날짜 */
    day: date().notNull(),
    visitorId: uuid("visitor_id").notNull(),
    count: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.visitorId] })],
);

/** 질문 하나가 답변이 될 때까지의 전체 과정 */
export const traces = pgTable(
  "traces",
  {
    // LangGraph의 runId는 재개할 때 바뀌므로 직접 만든 ID를 쓴다
    id: uuid().primaryKey().defaultRandom(),
    threadId: text("thread_id").notNull(),
    /** 질문한 사람의 이름표. 확인된 신원이 아니며, 이 컬럼보다 먼저 저장된 기록에는 없다. */
    nickname: text(),
    question: text().notNull(),
    answer: text(),
    status: text({ enum: RUN_STATUSES }).notNull().default("running"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [index("traces_started_at_idx").on(t.startedAt)],
);

/** 그 과정에서 일어난 작업 하나 */
export const spans = pgTable(
  "spans",
  {
    /** 콜백의 runId */
    id: uuid().primaryKey(),
    traceId: uuid("trace_id")
      .notNull()
      .references(() => traces.id, { onDelete: "cascade" }),
    // 저장하지 않는 내부 단계가 부모일 수 있어 외래 키를 걸지 않는다
    parentId: uuid("parent_id"),
    kind: text({ enum: SPAN_KINDS }).notNull(),
    name: text().notNull(),
    status: text({ enum: RUN_STATUSES }).notNull().default("running"),
    step: integer(),
    input: jsonb(),
    output: jsonb(),
    error: text(),
    /** 모델과 토큰은 llm 단계에만 있다 */
    model: text(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [index("spans_trace_id_started_at_idx").on(t.traceId, t.startedAt)],
);
