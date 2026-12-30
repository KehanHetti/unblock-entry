CREATE TABLE "activity_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"import_id" uuid NOT NULL,
	"action_id" text NOT NULL,
	"event" text NOT NULL,
	"entity" text,
	"previous" jsonb,
	"next" jsonb,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_logs_import_id_action_id_unique" UNIQUE("import_id","action_id")
);
--> statement-breakpoint
CREATE TABLE "commitments" (
	"id" serial PRIMARY KEY NOT NULL,
	"import_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"promised_date" date,
	"expression" text NOT NULL,
	"quote" text NOT NULL,
	"kind" text NOT NULL,
	"source" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contacts" (
	"import_id" uuid NOT NULL,
	"name" text NOT NULL,
	"org" text NOT NULL,
	"type" text NOT NULL,
	"email" text,
	"esc_name" text,
	"esc_email" text,
	CONSTRAINT "contacts_import_id_name_pk" PRIMARY KEY("import_id","name")
);
--> statement-breakpoint
CREATE TABLE "email_drafts" (
	"import_id" uuid NOT NULL,
	"contact" text NOT NULL,
	"recipient" text NOT NULL,
	"cc" text,
	"sender" text NOT NULL,
	"sender_confirmed" boolean DEFAULT false NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"item_ids" jsonb NOT NULL,
	"stage" text NOT NULL,
	"source" text NOT NULL,
	"model" text,
	"findings" jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"approved_version" integer,
	"facts_hash" text NOT NULL,
	"exception_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_drafts_import_id_contact_pk" PRIMARY KEY("import_id","contact")
);
--> statement-breakpoint
CREATE TABLE "evaluations" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"test_id" text NOT NULL,
	"kind" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"expected" jsonb,
	"actual" jsonb,
	"passed" boolean,
	"error" text,
	"retries" integer DEFAULT 0 NOT NULL,
	"human_review" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"filename" text NOT NULL,
	"fingerprint" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "items" (
	"import_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"source_row" integer NOT NULL,
	"project" text NOT NULL,
	"title" text NOT NULL,
	"type" text NOT NULL,
	"owed_by" text NOT NULL,
	"org" text NOT NULL,
	"party_type" text NOT NULL,
	"email" text,
	"requested_by" text NOT NULL,
	"date_requested" date,
	"date_due" date,
	"status" text NOT NULL,
	"date_received" date,
	"reminders_sent" integer NOT NULL,
	"last_reminder" date,
	"priority" text NOT NULL,
	"blocking" text,
	"notes" text,
	CONSTRAINT "items_import_id_item_id_pk" PRIMARY KEY("import_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"import_id" uuid NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "projects_import_id_name_unique" UNIQUE("import_id","name")
);
--> statement-breakpoint
CREATE TABLE "proposed_updates" (
	"id" serial PRIMARY KEY NOT NULL,
	"import_id" uuid NOT NULL,
	"reply_id" uuid NOT NULL,
	"item_id" text,
	"action" text NOT NULL,
	"quote" text NOT NULL,
	"decision" text DEFAULT 'pending' NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"contact" text NOT NULL,
	"message" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"output" jsonb NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"import_id" uuid PRIMARY KEY NOT NULL,
	"today" date NOT NULL,
	"gap_days" integer NOT NULL,
	"escalate_after" integer NOT NULL,
	"heads_up_days" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commitments" ADD CONSTRAINT "commitments_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_drafts" ADD CONSTRAINT "email_drafts_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_import_id_project_projects_import_id_name_fk" FOREIGN KEY ("import_id","project") REFERENCES "public"."projects"("import_id","name") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposed_updates" ADD CONSTRAINT "proposed_updates_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposed_updates" ADD CONSTRAINT "proposed_updates_reply_id_replies_id_fk" FOREIGN KEY ("reply_id") REFERENCES "public"."replies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replies" ADD CONSTRAINT "replies_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "commitments_import_id_index" ON "commitments" USING btree ("import_id");--> statement-breakpoint
CREATE INDEX "items_import_id_owed_by_index" ON "items" USING btree ("import_id","owed_by");