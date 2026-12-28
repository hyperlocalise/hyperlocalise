-- Keeps the texts of a translation memory entry when they are replaced (HL-1637). go-svc, the web
-- app, imports and jobs all change entries, so the database does it for each of them. The WHEN
-- condition skips updates that leave the texts and locales alone, such as a review.
CREATE OR REPLACE FUNCTION keep_memory_entry_version() RETURNS trigger AS $$
BEGIN
    INSERT INTO memory_entry_versions
        (memory_entry_id, version, source_locale, target_locale, source_text, target_text, replaced_at)
    VALUES (OLD.id, OLD.version, OLD.source_locale, OLD.target_locale, OLD.source_text, OLD.target_text, NEW.updated_at)
    ON CONFLICT (memory_entry_id, version) DO NOTHING;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER memory_entries_keep_version
    AFTER UPDATE ON memory_entries
    FOR EACH ROW
    WHEN ((OLD.source_locale, OLD.target_locale, OLD.source_text, OLD.target_text)
        IS DISTINCT FROM (NEW.source_locale, NEW.target_locale, NEW.source_text, NEW.target_text))
    EXECUTE FUNCTION keep_memory_entry_version();
