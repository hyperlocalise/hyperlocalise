ALTER TABLE "projects" ADD COLUMN "source_review_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_templates" ADD COLUMN "source_review_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "repository_source_file_versions" ADD COLUMN "source_review_hold" jsonb;--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD COLUMN "source_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD COLUMN "source_approved_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD CONSTRAINT "project_translation_keys_source_approved_by_user_id_users_id_fk" FOREIGN KEY ("source_approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_repository_source_file_versions_source_review_hold" ON "repository_source_file_versions" USING btree ("created_at") WHERE "repository_source_file_versions"."source_review_hold" is not null;--> statement-breakpoint
CREATE INDEX "idx_project_translation_keys_source_approved_by" ON "project_translation_keys" USING btree ("source_approved_by_user_id") WHERE "project_translation_keys"."source_approved_by_user_id" is not null;--> statement-breakpoint
-- An approval is of the text it was given for, so a changed source text needs a new one, whoever
-- writes it (go-svc, the public API, uploads, branch merges). A write that approves the new text
-- sets source_approved_at itself and keeps it. Surrounding whitespace alone is not a change, as on
-- import. The trigger of 0306 runs this on every update of source_text that changes it.
CREATE OR REPLACE FUNCTION set_project_translation_key_source_text_changed_at() RETURNS trigger AS $$
BEGIN
    NEW.source_text_changed_at := now();
    IF NEW.source_approved_at IS NOT DISTINCT FROM OLD.source_approved_at
        AND btrim(NEW.source_text, E' \t\r\n') <> btrim(OLD.source_text, E' \t\r\n') THEN
        NEW.source_approved_at := NULL;
        NEW.source_approved_by_user_id := NULL;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
