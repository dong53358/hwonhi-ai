ALTER TABLE "threads" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "last_asked_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "waiting" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- 이미 있던 대화는 실행 기록에서 채운다. 기록이 없으면 제목을 알 수 없다.
UPDATE "threads" SET
	"title" = coalesce((SELECT "question" FROM "traces" WHERE "thread_id" = "threads"."id" ORDER BY "started_at" LIMIT 1), '제목 없는 대화'),
	"last_asked_at" = coalesce((SELECT max("started_at") FROM "traces" WHERE "thread_id" = "threads"."id"), "created_at"),
	"waiting" = coalesce((SELECT "status" = 'waiting' FROM "traces" WHERE "thread_id" = "threads"."id" ORDER BY "started_at" DESC LIMIT 1), false);--> statement-breakpoint
ALTER TABLE "threads" ALTER COLUMN "title" SET NOT NULL;
