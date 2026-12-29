CREATE TABLE "question_usage" (
	"day" date NOT NULL,
	"visitor_id" uuid NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "question_usage_day_visitor_id_pk" PRIMARY KEY("day","visitor_id")
);
