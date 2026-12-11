-- Turns the spike triggers off and keeps the table and column, for trigger-off timings.
DROP TRIGGER IF EXISTS sync_log_translation ON project_translations;
DROP TRIGGER IF EXISTS sync_bump_version ON project_translations;
