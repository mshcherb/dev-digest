CREATE TABLE "eval_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"state" text NOT NULL,
	"note" text,
	"pr_number" integer,
	"pr_title" text NOT NULL,
	"pr_author" text,
	"pr_body" text,
	"diff" text NOT NULL,
	"expectations" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"source_finding_id" uuid,
	"provenance" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eval_run_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"case_name" text NOT NULL,
	"case_kind" text NOT NULL,
	"content_hash" text NOT NULL,
	"pr_number" integer,
	"pr_title" text NOT NULL,
	"pr_author" text,
	"pr_body" text,
	"diff" text NOT NULL,
	"expectations" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"error_reason" text,
	"passed" boolean,
	"expected" integer,
	"got" integer,
	"outcomes" jsonb,
	"kept" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dropped" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"matched" integer DEFAULT 0 NOT NULL,
	"violated" integer DEFAULT 0 NOT NULL,
	"duplicates" integer DEFAULT 0 NOT NULL,
	"unlabelled" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"cost_usd" double precision
);
--> statement-breakpoint
CREATE TABLE "eval_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"agent_name" text NOT NULL,
	"agent_version" integer NOT NULL,
	"scope" text NOT NULL,
	"status" text NOT NULL,
	"fail_reason" text,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"strategy" text NOT NULL,
	"system_prompt" text NOT NULL,
	"skills" jsonb NOT NULL,
	"fingerprint" text NOT NULL,
	"dataset_version" text NOT NULL,
	"case_count" integer NOT NULL,
	"tp" integer DEFAULT 0 NOT NULL,
	"must_find_total" integer DEFAULT 0 NOT NULL,
	"fp" integer DEFAULT 0 NOT NULL,
	"kept" integer DEFAULT 0 NOT NULL,
	"dropped" integer DEFAULT 0 NOT NULL,
	"duplicates" integer DEFAULT 0 NOT NULL,
	"unlabelled" integer DEFAULT 0 NOT NULL,
	"passed" integer DEFAULT 0 NOT NULL,
	"scored" integer DEFAULT 0 NOT NULL,
	"errors" integer DEFAULT 0 NOT NULL,
	"recall" double precision,
	"precision" double precision,
	"grounding" double precision,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"cost_usd" double precision,
	"cost_complete" boolean DEFAULT true NOT NULL,
	"duration_ms" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_run_results" ADD CONSTRAINT "eval_run_results_run_id_eval_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."eval_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "eval_cases_source_finding_uq" ON "eval_cases" USING btree ("source_finding_id");--> statement-breakpoint
CREATE INDEX "eval_cases_agent_idx" ON "eval_cases" USING btree ("agent_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "eval_run_results_run_case_uq" ON "eval_run_results" USING btree ("run_id","case_id");--> statement-breakpoint
CREATE INDEX "eval_run_results_case_idx" ON "eval_run_results" USING btree ("case_id");--> statement-breakpoint
CREATE UNIQUE INDEX "eval_runs_agent_running_uq" ON "eval_runs" USING btree ("agent_id") WHERE "eval_runs"."status" = 'running';--> statement-breakpoint
CREATE INDEX "eval_runs_ws_started_idx" ON "eval_runs" USING btree ("workspace_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "eval_runs_agent_started_idx" ON "eval_runs" USING btree ("agent_id","started_at" DESC NULLS LAST);