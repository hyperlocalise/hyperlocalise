-- go-svc progress stores each key's source word count lazily (source_word_count). Any write that
-- changes the source text clears it here, so every writer stays correct without knowing the
-- count, and the next progress read counts that key again.
CREATE OR REPLACE FUNCTION clear_project_translation_key_source_word_count() RETURNS trigger AS $$
BEGIN
    IF NEW.source_text IS DISTINCT FROM OLD.source_text THEN
        NEW.source_word_count := NULL;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER project_translation_keys_clear_source_word_count
    BEFORE UPDATE OF source_text ON project_translation_keys
    FOR EACH ROW EXECUTE FUNCTION clear_project_translation_key_source_word_count();
