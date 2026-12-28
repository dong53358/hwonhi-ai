ALTER TABLE "spans" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "spans" ADD COLUMN "input_tokens" integer;--> statement-breakpoint
ALTER TABLE "spans" ADD COLUMN "output_tokens" integer;