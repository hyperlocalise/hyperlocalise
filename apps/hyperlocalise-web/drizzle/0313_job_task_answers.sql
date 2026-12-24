CREATE TABLE "job_task_answers" (
	"job_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"answer" text NOT NULL,
	"reason" text,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_task_answers_job_id_user_id_pk" PRIMARY KEY("job_id","user_id"),
	CONSTRAINT "job_task_answers_answer" CHECK ("job_task_answers"."answer" IN ('accepted', 'declined'))
);
--> statement-breakpoint
ALTER TABLE "job_task_answers" ADD CONSTRAINT "job_task_answers_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_task_answers" ADD CONSTRAINT "job_task_answers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_task_answers" ADD CONSTRAINT "job_task_answers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_job_task_answers_user" ON "job_task_answers" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_job_task_answers_organization" ON "job_task_answers" USING btree ("organization_id");