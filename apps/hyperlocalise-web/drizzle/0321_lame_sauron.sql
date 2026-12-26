ALTER TABLE "issue_tracker_links" ALTER COLUMN "finding_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_tracker_links" ALTER COLUMN "target_locale" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_tracker_links" ALTER COLUMN "check_type" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_tracker_links" ADD COLUMN "query_id" uuid;--> statement-breakpoint
ALTER TABLE "issue_tracker_links" ADD CONSTRAINT "issue_tracker_links_query_id_issue_sheet_issues_id_fk" FOREIGN KEY ("query_id") REFERENCES "public"."issue_sheet_issues"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "issue_tracker_links_query" ON "issue_tracker_links" USING btree ("query_id","tracker");