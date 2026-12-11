-- Removes everything sync-changes.sql added.
DROP TRIGGER IF EXISTS sync_log_translation ON project_translations;
DROP TRIGGER IF EXISTS sync_bump_version ON project_translations;
DROP FUNCTION IF EXISTS sync_log_translation();
DROP FUNCTION IF EXISTS sync_bump_version();
DROP TABLE IF EXISTS sync_changes;
ALTER TABLE project_translations DROP COLUMN IF EXISTS version;
