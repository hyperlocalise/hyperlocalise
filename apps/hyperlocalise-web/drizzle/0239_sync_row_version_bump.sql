-- Synced rows carry a monotonic version that clients use as a base version (HL-1097). The
-- database bumps it on every update that changes the row, so go-svc, the web app and the public
-- API all get it without code changes. A writer cannot set it: the trigger always keeps the stored
-- value or takes the stored value + 1.
--
-- Bookkeeping columns do not count as a change, so writes that leave what a client sees alone keep
-- the version: updated_at (touched by no-op upserts such as re-locking a locked segment) and
-- source_word_count (a cache go-svc fills on progress reads).
CREATE OR REPLACE FUNCTION bump_sync_row_version() RETURNS trigger AS $$
BEGIN
    IF (to_jsonb(NEW) - 'version' - 'updated_at' - 'source_word_count')
        IS DISTINCT FROM (to_jsonb(OLD) - 'version' - 'updated_at' - 'source_word_count') THEN
        NEW.version := OLD.version + 1;
    ELSE
        NEW.version := OLD.version;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER project_translations_bump_version
    BEFORE UPDATE ON project_translations
    FOR EACH ROW EXECUTE FUNCTION bump_sync_row_version();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_bump_version
    BEFORE UPDATE ON project_translation_keys
    FOR EACH ROW EXECUTE FUNCTION bump_sync_row_version();--> statement-breakpoint
CREATE TRIGGER project_translation_comments_bump_version
    BEFORE UPDATE ON project_translation_comments
    FOR EACH ROW EXECUTE FUNCTION bump_sync_row_version();--> statement-breakpoint
CREATE TRIGGER project_cat_segment_locks_bump_version
    BEFORE UPDATE ON project_cat_segment_locks
    FOR EACH ROW EXECUTE FUNCTION bump_sync_row_version();
