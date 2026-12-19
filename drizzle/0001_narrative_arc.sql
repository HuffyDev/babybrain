CREATE TABLE "goals" (
	"id" serial PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"age_s" integer,
	"text" text NOT NULL,
	"why" text NOT NULL,
	"metric" text NOT NULL,
	"baseline" integer NOT NULL,
	"target" integer NOT NULL,
	"deadline_age_s" integer NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"result" text
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"age_s" integer,
	"stage" text NOT NULL,
	"step_id" text,
	"kind" text DEFAULT 'milestone' NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"uncertainty" text,
	"memory_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"prior_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"people" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"model" text DEFAULT 'unknown' NOT NULL
);
--> statement-breakpoint
CREATE INDEX "journal_step_idx" ON "journal_entries" USING btree ("step_id");