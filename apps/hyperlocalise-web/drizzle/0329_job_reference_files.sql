CREATE TABLE "job_reference_files" (
	"organization_id" uuid NOT NULL,
	"job_id" text NOT NULL,
	"stored_file_id" text NOT NULL,
	"added_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_reference_files_job_id_stored_file_id_pk" PRIMARY KEY("job_id","stored_file_id")
);
--> statement-breakpoint
ALTER TABLE "job_reference_files" ADD CONSTRAINT "job_reference_files_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_reference_files" ADD CONSTRAINT "job_reference_files_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_reference_files" ADD CONSTRAINT "job_reference_files_stored_file_id_stored_files_id_fk" FOREIGN KEY ("stored_file_id") REFERENCES "public"."stored_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_reference_files" ADD CONSTRAINT "job_reference_files_added_by_user_id_users_id_fk" FOREIGN KEY ("added_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_job_reference_files_stored_file" ON "job_reference_files" USING btree ("stored_file_id");--> statement-breakpoint
CREATE INDEX "idx_job_reference_files_organization" ON "job_reference_files" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "idx_job_reference_files_added_by_user" ON "job_reference_files" USING btree ("added_by_user_id");