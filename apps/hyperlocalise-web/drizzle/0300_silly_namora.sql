CREATE TABLE "issue_comment_agent_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"issue_id" uuid NOT NULL,
	"request_comment_id" uuid NOT NULL,
	"reply_comment_id" uuid,
	"requested_by_user_id" uuid,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempt" integer DEFAULT 1 NOT NULL,
	"error_code" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issue_comment_agent_replies_status_check" CHECK ("issue_comment_agent_replies"."status" in ('queued', 'running', 'done', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "issue_sheet_comments" ADD COLUMN "author_kind" text DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_comment_agent_replies" ADD CONSTRAINT "issue_comment_agent_replies_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_comment_agent_replies" ADD CONSTRAINT "issue_comment_agent_replies_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_comment_agent_replies" ADD CONSTRAINT "issue_comment_agent_replies_issue_id_issue_sheet_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue_sheet_issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_comment_agent_replies" ADD CONSTRAINT "issue_comment_agent_replies_request_comment_id_issue_sheet_comments_id_fk" FOREIGN KEY ("request_comment_id") REFERENCES "public"."issue_sheet_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_comment_agent_replies" ADD CONSTRAINT "issue_comment_agent_replies_reply_comment_id_issue_sheet_comments_id_fk" FOREIGN KEY ("reply_comment_id") REFERENCES "public"."issue_sheet_comments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_comment_agent_replies" ADD CONSTRAINT "issue_comment_agent_replies_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "issue_comment_agent_replies_request_comment_key" ON "issue_comment_agent_replies" USING btree ("request_comment_id");--> statement-breakpoint
CREATE INDEX "idx_issue_comment_agent_replies_issue" ON "issue_comment_agent_replies" USING btree ("issue_id");--> statement-breakpoint
CREATE INDEX "idx_issue_comment_agent_replies_reply_comment" ON "issue_comment_agent_replies" USING btree ("reply_comment_id");--> statement-breakpoint
ALTER TABLE "issue_sheet_comments" ADD CONSTRAINT "issue_sheet_comments_author_kind_check" CHECK ("issue_sheet_comments"."author_kind" in ('user', 'agent'));