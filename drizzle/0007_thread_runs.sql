CREATE TABLE "thread_runs" (
	"thread_id" text PRIMARY KEY NOT NULL,
	"run_id" uuid NOT NULL,
	"stop_requested" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
