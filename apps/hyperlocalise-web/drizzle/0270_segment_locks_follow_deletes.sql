-- project_cat_segment_locks has no foreign key to the rows it locks, because its project_id is
-- also an external TMS id (`ext:crowdin:42`) and its external_string_id is a key id, a file id or
-- a file path. These triggers remove the locks of a native project's rows when they are deleted,
-- by any writer and by cascade: a key's locks with the key, a file's with the file, every lock
-- with the project. Each removal reaches clients as a segment_lock tombstone.
CREATE OR REPLACE FUNCTION delete_segment_locks_of_deleted_keys() RETURNS trigger AS $$
BEGIN
    DELETE FROM project_cat_segment_locks l
    USING deleted_rows d
    WHERE l.organization_id = d.organization_id
        AND l.project_id = d.project_id
        AND l.external_string_id = d.id::text;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER project_translation_keys_delete_segment_locks
    AFTER DELETE ON project_translation_keys
    REFERENCING OLD TABLE AS deleted_rows
    FOR EACH STATEMENT EXECUTE FUNCTION delete_segment_locks_of_deleted_keys();--> statement-breakpoint
-- A whole-file segment is locked by the file id, or by its path (`image:locales/hero.png`), which
-- every branch's copy of the file shares; a path lock goes with the last copy.
CREATE OR REPLACE FUNCTION delete_segment_locks_of_deleted_files() RETURNS trigger AS $$
BEGIN
    DELETE FROM project_cat_segment_locks l
    USING deleted_rows d
    WHERE l.organization_id = d.organization_id
        AND l.project_id = d.project_id
        AND (
            l.external_string_id = d.id::text
            OR (
                l.external_string_id IN (
                    'binary:' || d.source_path, 'image:' || d.source_path, 'video:' || d.source_path
                )
                AND NOT EXISTS (
                    SELECT 1 FROM repository_source_files f
                    WHERE f.project_id = d.project_id AND f.source_path = d.source_path
                )
            )
        );
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER repository_source_files_delete_segment_locks
    AFTER DELETE ON repository_source_files
    REFERENCING OLD TABLE AS deleted_rows
    FOR EACH STATEMENT EXECUTE FUNCTION delete_segment_locks_of_deleted_files();--> statement-breakpoint
-- A project delete already writes one reset marker that says the scope is gone (0241), so its
-- locks go without tombstones: marking the project reset in this transaction first makes the
-- sync log skip them, as it does for rows written after a bulk reset.
CREATE OR REPLACE FUNCTION delete_segment_locks_of_deleted_projects() RETURNS trigger AS $$
BEGIN
    INSERT INTO sync_changes_tx_scopes AS s (txid, project_id, reset_project)
    SELECT pg_current_xact_id(), d.id, true FROM deleted_rows d
    ON CONFLICT (txid, project_id) DO UPDATE SET logged = 0, reset_project = true, reset_branch = NULL;
    DELETE FROM project_cat_segment_locks l
    USING deleted_rows d
    WHERE l.organization_id = d.organization_id
        AND l.project_id = d.id;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER projects_delete_segment_locks
    AFTER DELETE ON projects
    REFERENCING OLD TABLE AS deleted_rows
    FOR EACH STATEMENT EXECUTE FUNCTION delete_segment_locks_of_deleted_projects();
