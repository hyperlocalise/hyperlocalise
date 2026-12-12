-- Source writers flag a key's translations outdated (source_outdated) when its source text
-- changes. Any write that re-confirms a translation clears the flag here, so every translation
-- writer (go-svc, the public API, jobs, imports, the web app) stays correct without knowing it:
-- new text, or an approval (a status moving to approved, or an approved row reviewed again).
CREATE OR REPLACE FUNCTION clear_project_translation_source_outdated() RETURNS trigger AS $$
BEGIN
    IF OLD.source_outdated AND NEW.source_outdated AND (
        NEW.text IS DISTINCT FROM OLD.text
        OR (NEW.status = 'approved' AND (
            OLD.status IS DISTINCT FROM 'approved'
            OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
        ))
    ) THEN
        NEW.source_outdated := false;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER project_translations_clear_source_outdated
    BEFORE UPDATE ON project_translations
    FOR EACH ROW EXECUTE FUNCTION clear_project_translation_source_outdated();
