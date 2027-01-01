CREATE TABLE "job_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"job_id" text NOT NULL,
	"parent_id" uuid,
	"author_user_id" uuid,
	"body" text NOT NULL,
	"mentioned_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"edited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "job_comments" ADD CONSTRAINT "job_comments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_comments" ADD CONSTRAINT "job_comments_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_comments" ADD CONSTRAINT "job_comments_parent_id_job_comments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."job_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_comments" ADD CONSTRAINT "job_comments_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_job_comments_job_created" ON "job_comments" USING btree ("job_id","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_job_comments_organization" ON "job_comments" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "idx_job_comments_parent" ON "job_comments" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "idx_job_comments_author" ON "job_comments" USING btree ("author_user_id");