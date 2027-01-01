CREATE TABLE "fee_claims" (
	"id" serial PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"age_s" integer,
	"sol" double precision NOT NULL,
	"tx_sig" text,
	"proof_url" text
);
--> statement-breakpoint
CREATE TABLE "locks" (
	"id" serial PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"age_s" integer NOT NULL,
	"tokens" double precision NOT NULL,
	"sol" double precision NOT NULL,
	"escrow" text NOT NULL,
	"tx_sig" text,
	"proof_url" text,
	"cliff_age_s" double precision NOT NULL,
	"action_id" integer
);
--> statement-breakpoint
CREATE TABLE "weeks_reached" (
	"week" integer PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"age_s" integer,
	"locked_tokens" double precision NOT NULL,
	"tx_sig" text,
	"proof_url" text,
	"status" text DEFAULT 'running' NOT NULL
);
--> statement-breakpoint
CREATE INDEX "locks_cliff_idx" ON "locks" USING btree ("cliff_age_s");