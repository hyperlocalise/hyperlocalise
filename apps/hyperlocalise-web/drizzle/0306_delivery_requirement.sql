ALTER TABLE "projects" ADD COLUMN "delivery_requirement" text DEFAULT 'any' NOT NULL;--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD COLUMN "source_text_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_delivery_requirement_check" CHECK ("projects"."delivery_requirement" in ('any', 'approved', 'one_review', 'two_reviews'));--> statement-breakpoint
-- A project can ask for finished reviews before it delivers a translation (delivery_requirement).
-- Reviews finished before the source text changed were of the old source, so the key keeps the
-- time of its last change. A trigger, so every source writer (go-svc, the public API, uploads,
-- branch merges) stays correct without knowing it.
CREATE OR REPLACE FUNCTION set_project_translation_key_source_text_changed_at() RETURNS trigger AS $$
BEGIN
    NEW.source_text_changed_at := now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER project_translation_keys_source_text_changed_at
    BEFORE UPDATE OF source_text ON project_translation_keys
    FOR EACH ROW WHEN (NEW.source_text IS DISTINCT FROM OLD.source_text)
    EXECUTE FUNCTION set_project_translation_key_source_text_changed_at();
