-- HL-1088 spike. Throwaway: not a Drizzle migration. Undo with sync-changes-down.sql.

ALTER TABLE project_translations ADD COLUMN IF NOT EXISTS version bigint NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS sync_changes (
    seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- The top-level transaction that wrote the change. Readers order and filter on it.
    txid xid8 NOT NULL DEFAULT pg_current_xact_id(),
    organization_id uuid NOT NULL,
    project_id text NOT NULL,
    entity_kind text NOT NULL,
    entity_id uuid NOT NULL,
    -- Scope of a translation, copied from the row so a tombstone still carries it after the
    -- key is gone.
    translation_key_id uuid,
    target_locale text,
    version bigint NOT NULL,
    deleted boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_sync_changes_project_txid ON sync_changes (project_id, txid, seq);

-- BEFORE: bump the row version. On INSERT ... ON CONFLICT DO UPDATE the BEFORE INSERT trigger
-- fires even when the row turns into an update, so nothing is logged here.
CREATE OR REPLACE FUNCTION sync_bump_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.version := 1;
    ELSE
        NEW.version := OLD.version + 1;
    END IF;
    RETURN NEW;
END $$;

-- AFTER: log what happened to the row. Cascaded deletes fire it too.
CREATE OR REPLACE FUNCTION sync_log_translation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        INSERT INTO sync_changes (organization_id, project_id, entity_kind, entity_id, translation_key_id, target_locale, version, deleted)
        VALUES (OLD.organization_id, OLD.project_id, 'translation', OLD.id, OLD.translation_key_id, OLD.target_locale, OLD.version + 1, true);
    ELSE
        INSERT INTO sync_changes (organization_id, project_id, entity_kind, entity_id, translation_key_id, target_locale, version)
        VALUES (NEW.organization_id, NEW.project_id, 'translation', NEW.id, NEW.translation_key_id, NEW.target_locale, NEW.version);
    END IF;
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS sync_bump_version ON project_translations;
CREATE TRIGGER sync_bump_version BEFORE INSERT OR UPDATE ON project_translations
    FOR EACH ROW EXECUTE FUNCTION sync_bump_version();

DROP TRIGGER IF EXISTS sync_log_translation ON project_translations;
CREATE TRIGGER sync_log_translation AFTER INSERT OR UPDATE OR DELETE ON project_translations
    FOR EACH ROW EXECUTE FUNCTION sync_log_translation();
