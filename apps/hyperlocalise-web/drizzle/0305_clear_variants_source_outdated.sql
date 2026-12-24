-- A new source image or video flags its translated files outdated (source_outdated). As for text
-- (0248), any write that re-confirms a translated file clears the flag here, so every writer
-- (go-svc, jobs, imports, the web app) stays correct without knowing it: another translated file,
-- or an approval (a status moving to approved, or an approved file reviewed again).
CREATE OR REPLACE FUNCTION clear_file_variant_source_outdated() RETURNS trigger AS $$
BEGIN
    IF OLD.source_outdated AND NEW.source_outdated AND (
        NEW.stored_file_id IS DISTINCT FROM OLD.stored_file_id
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
CREATE TRIGGER project_image_variants_clear_source_outdated
    BEFORE UPDATE ON project_image_variants
    FOR EACH ROW EXECUTE FUNCTION clear_file_variant_source_outdated();--> statement-breakpoint
CREATE TRIGGER project_video_variants_clear_source_outdated
    BEFORE UPDATE ON project_video_variants
    FOR EACH ROW EXECUTE FUNCTION clear_file_variant_source_outdated();
