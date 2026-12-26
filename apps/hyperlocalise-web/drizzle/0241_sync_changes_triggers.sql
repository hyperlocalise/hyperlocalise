-- Harmonia change log (HL-1098). Triggers on every synced table write `sync_changes`, so go-svc,
-- the web app and the public API feed it without code changes.
--
-- Reader contract (HL-1102): the cursor is a pg_snapshot. A poll returns the rows of every
-- transaction the current snapshot sees and the cursor's does not, in seq order, so each committed
-- transaction arrives whole in one batch. Within a batch:
--   * a row change carries the row's new version; a tombstone (`deleted`) carries the deleted
--     version + 1. Cascaded translation and comment tombstones have no branch: route them by
--     translation_key_id.
--   * a `reset` marker means: re-snapshot this scope after applying the batch. The scope is the
--     project (and `branch_name` when set), or the whole organization when project_id is null.
--     `deleted` on a marker means the scope itself was deleted. Changes in the same transaction
--     for a reset scope may be left out of the log; the re-snapshot covers them.
--   * a cursor whose snapshot xmin is <= sync_changes_retention.pruned_through_txid may have
--     lost changes to retention; its client must re-snapshot.
--
-- Writers that know the mutation behind a write set `SET LOCAL sync.operation_id = '<id>'`.
-- `sync.reset_threshold` overrides the bulk threshold for a session (tests, HL-1137 tuning), and
-- `sync.bulk = 'on'` makes a transaction reset its scopes (see sync_changes_reset_threshold).

-- Versions: a writer cannot set one. Inserts start at 1; HL-1097 already bumps on update.
CREATE OR REPLACE FUNCTION bump_sync_row_version() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.version := 1;
    ELSIF (to_jsonb(NEW) - 'version' - 'updated_at' - 'source_word_count')
        IS DISTINCT FROM (to_jsonb(OLD) - 'version' - 'updated_at' - 'source_word_count') THEN
        NEW.version := OLD.version + 1;
    ELSE
        NEW.version := OLD.version;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
DROP TRIGGER project_translations_bump_version ON project_translations;--> statement-breakpoint
DROP TRIGGER project_translation_keys_bump_version ON project_translation_keys;--> statement-breakpoint
DROP TRIGGER project_translation_comments_bump_version ON project_translation_comments;--> statement-breakpoint
DROP TRIGGER project_cat_segment_locks_bump_version ON project_cat_segment_locks;--> statement-breakpoint
CREATE TRIGGER project_translations_bump_version
    BEFORE INSERT OR UPDATE ON project_translations
    FOR EACH ROW EXECUTE FUNCTION bump_sync_row_version();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_bump_version
    BEFORE INSERT OR UPDATE ON project_translation_keys
    FOR EACH ROW EXECUTE FUNCTION bump_sync_row_version();--> statement-breakpoint
CREATE TRIGGER project_translation_comments_bump_version
    BEFORE INSERT OR UPDATE ON project_translation_comments
    FOR EACH ROW EXECUTE FUNCTION bump_sync_row_version();--> statement-breakpoint
CREATE TRIGGER project_cat_segment_locks_bump_version
    BEFORE INSERT OR UPDATE ON project_cat_segment_locks
    FOR EACH ROW EXECUTE FUNCTION bump_sync_row_version();--> statement-breakpoint

-- Per-transaction bookkeeping for the bulk threshold: how many rows each transaction has logged
-- per project, and which scopes it has already reset. Only the writing transaction touches its
-- rows; rolled-back rows vanish with it. Retention removes rows of finished transactions.
CREATE UNLOGGED TABLE sync_changes_tx_scopes (
    txid xid8 NOT NULL,
    project_id text NOT NULL,
    logged integer NOT NULL DEFAULT 0,
    -- The one branch every logged row so far had, while `mixed` is false.
    branch_name text,
    mixed boolean NOT NULL DEFAULT false,
    reset_project boolean NOT NULL DEFAULT false,
    reset_branch text,
    PRIMARY KEY (txid, project_id)
);--> statement-breakpoint

CREATE TYPE sync_change_input AS (
    organization_id uuid,
    project_id text,
    branch_name text,
    entity_kind text,
    entity_id uuid,
    translation_key_id uuid,
    target_locale text,
    version bigint,
    deleted boolean
);--> statement-breakpoint

-- Rows logged per transaction and project before they are replaced by one reset marker.
-- HL-1137 sets the final number from the HL-1094 measurements. A writer that splits one large
-- operation into several transactions sets `SET LOCAL sync.bulk = 'on'` in each, so each
-- writes a reset marker however few rows it holds.
CREATE OR REPLACE FUNCTION sync_changes_reset_threshold() RETURNS integer AS $$
    SELECT CASE WHEN current_setting('sync.bulk', true) = 'on' THEN 0
        ELSE coalesce(nullif(current_setting('sync.reset_threshold', true), '')::integer, 5000) END;
$$ LANGUAGE sql STABLE;--> statement-breakpoint

-- Appends one statement's changes, applying the per-transaction threshold per project.
CREATE OR REPLACE FUNCTION sync_changes_append(changes sync_change_input[]) RETURNS void AS $$
DECLARE
    tx xid8 := pg_current_xact_id();
    threshold integer := sync_changes_reset_threshold();
    operation text := nullif(current_setting('sync.operation_id', true), '');
    scope record;
    state sync_changes_tx_scopes%ROWTYPE;
    found_state boolean;
    total integer;
    now_mixed boolean;
    marker_branch text;
BEGIN
    IF cardinality(changes) = 0 THEN
        RETURN;
    END IF;
    FOR scope IN
        SELECT c.organization_id, c.project_id, count(*)::integer AS n,
            count(DISTINCT c.branch_name) > 1 OR count(c.branch_name) < count(*) AS mixed,
            min(c.branch_name) AS branch_name
        FROM unnest(changes) c
        GROUP BY c.organization_id, c.project_id
    LOOP
        SELECT * INTO state FROM sync_changes_tx_scopes s WHERE s.txid = tx AND s.project_id = scope.project_id;
        found_state := FOUND;
        -- A scope this transaction already reset needs no more rows: its clients re-snapshot
        -- after the whole transaction.
        CONTINUE WHEN found_state AND (state.reset_project
            OR (NOT scope.mixed AND state.reset_branch IS NOT DISTINCT FROM scope.branch_name AND state.reset_branch IS NOT NULL));

        total := coalesce(state.logged, 0) + scope.n;
        now_mixed := scope.mixed OR (found_state AND (state.mixed OR state.reset_branch IS NOT NULL
            OR (state.logged > 0 AND state.branch_name IS DISTINCT FROM scope.branch_name)));

        IF total > threshold THEN
            marker_branch := CASE WHEN now_mixed THEN NULL ELSE scope.branch_name END;
            -- Drop what this transaction logged for the scope; the marker covers it.
            DELETE FROM sync_changes c
            WHERE c.project_id = scope.project_id AND c.txid = tx AND c.entity_kind <> 'reset'
                AND (marker_branch IS NULL OR c.branch_name = marker_branch);
            INSERT INTO sync_changes (organization_id, project_id, branch_name, entity_kind, operation_id)
            VALUES (scope.organization_id, scope.project_id, marker_branch, 'reset', operation);
            INSERT INTO sync_changes_tx_scopes AS s (txid, project_id, logged, branch_name, mixed, reset_project, reset_branch)
            VALUES (tx, scope.project_id, 0, marker_branch, now_mixed, marker_branch IS NULL, marker_branch)
            ON CONFLICT (txid, project_id) DO UPDATE SET logged = 0, mixed = excluded.mixed,
                reset_project = excluded.reset_project, reset_branch = excluded.reset_branch;
        ELSE
            INSERT INTO sync_changes (organization_id, project_id, branch_name, entity_kind, entity_id,
                translation_key_id, target_locale, version, deleted, operation_id)
            SELECT c.organization_id, c.project_id, c.branch_name, c.entity_kind, c.entity_id,
                c.translation_key_id, c.target_locale, c.version, c.deleted, operation
            FROM unnest(changes) c
            WHERE c.organization_id = scope.organization_id AND c.project_id = scope.project_id;
            INSERT INTO sync_changes_tx_scopes AS s (txid, project_id, logged, branch_name, mixed)
            VALUES (tx, scope.project_id, total, scope.branch_name, now_mixed)
            ON CONFLICT (txid, project_id) DO UPDATE SET logged = excluded.logged,
                branch_name = coalesce(s.branch_name, excluded.branch_name), mixed = excluded.mixed;
        END IF;
    END LOOP;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- Statement-level AFTER triggers read the transition tables, so a bulk statement is one call.
-- An upsert fires the INSERT trigger for inserted rows and the UPDATE trigger for updated rows,
-- so each row is logged once. An update logs only when the BEFORE trigger bumped the version,
-- which skips writes that change nothing a client sees.
--
-- Deletes log a tombstone per row, cascaded rows included, unless the row's project or
-- organization is gone in this statement: those write one reset marker instead.

CREATE OR REPLACE FUNCTION sync_log_project_translations() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(n.organization_id, n.project_id, k.branch_name, 'translation', n.id,
                n.translation_key_id, n.target_locale, n.version, false)::sync_change_input
            FROM sync_new n LEFT JOIN project_translation_keys k ON k.id = n.translation_key_id));
    ELSIF TG_OP = 'UPDATE' THEN
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(n.organization_id, n.project_id, k.branch_name, 'translation', n.id,
                n.translation_key_id, n.target_locale, n.version, false)::sync_change_input
            FROM sync_new n JOIN sync_old o ON o.id = n.id
                LEFT JOIN project_translation_keys k ON k.id = n.translation_key_id
            WHERE n.version IS DISTINCT FROM o.version));
    ELSE
        -- A cascaded tombstone finds no key: it is already gone.
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(o.organization_id, o.project_id, k.branch_name, 'translation', o.id,
                o.translation_key_id, o.target_locale, o.version + 1, true)::sync_change_input
            FROM sync_old o LEFT JOIN project_translation_keys k ON k.id = o.translation_key_id
            WHERE EXISTS (SELECT 1 FROM projects p WHERE p.id = o.project_id)
                AND EXISTS (SELECT 1 FROM organizations g WHERE g.id = o.organization_id)));
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

CREATE OR REPLACE FUNCTION sync_log_project_translation_keys() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(n.organization_id, n.project_id, n.branch_name, 'translation_key', n.id,
                n.id, NULL, n.version, false)::sync_change_input
            FROM sync_new n));
    ELSIF TG_OP = 'UPDATE' THEN
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(n.organization_id, n.project_id, n.branch_name, 'translation_key', n.id,
                n.id, NULL, n.version, false)::sync_change_input
            FROM sync_new n JOIN sync_old o ON o.id = n.id
            WHERE n.version IS DISTINCT FROM o.version));
    ELSE
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(o.organization_id, o.project_id, o.branch_name, 'translation_key', o.id,
                o.id, NULL, o.version + 1, true)::sync_change_input
            FROM sync_old o
            WHERE EXISTS (SELECT 1 FROM projects p WHERE p.id = o.project_id)
                AND EXISTS (SELECT 1 FROM organizations g WHERE g.id = o.organization_id)));
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

CREATE OR REPLACE FUNCTION sync_log_project_translation_comments() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(n.organization_id, n.project_id, k.branch_name, 'translation_comment', n.id,
                n.translation_key_id, n.target_locale, n.version, false)::sync_change_input
            FROM sync_new n LEFT JOIN project_translation_keys k ON k.id = n.translation_key_id));
    ELSIF TG_OP = 'UPDATE' THEN
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(n.organization_id, n.project_id, k.branch_name, 'translation_comment', n.id,
                n.translation_key_id, n.target_locale, n.version, false)::sync_change_input
            FROM sync_new n JOIN sync_old o ON o.id = n.id
                LEFT JOIN project_translation_keys k ON k.id = n.translation_key_id
            WHERE n.version IS DISTINCT FROM o.version));
    ELSE
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(o.organization_id, o.project_id, k.branch_name, 'translation_comment', o.id,
                o.translation_key_id, o.target_locale, o.version + 1, true)::sync_change_input
            FROM sync_old o LEFT JOIN project_translation_keys k ON k.id = o.translation_key_id
            WHERE EXISTS (SELECT 1 FROM projects p WHERE p.id = o.project_id)
                AND EXISTS (SELECT 1 FROM organizations g WHERE g.id = o.organization_id)));
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- Segment locks have no branch, and project_id may name an external TMS project
-- (`ext:crowdin:42`) with no projects row, so only an organization delete suppresses tombstones.
CREATE OR REPLACE FUNCTION sync_log_project_cat_segment_locks() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(n.organization_id, n.project_id, NULL, 'segment_lock', n.id,
                NULL, n.target_locale, n.version, false)::sync_change_input
            FROM sync_new n));
    ELSIF TG_OP = 'UPDATE' THEN
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(n.organization_id, n.project_id, NULL, 'segment_lock', n.id,
                NULL, n.target_locale, n.version, false)::sync_change_input
            FROM sync_new n JOIN sync_old o ON o.id = n.id
            WHERE n.version IS DISTINCT FROM o.version));
    ELSE
        PERFORM sync_changes_append(ARRAY(
            SELECT ROW(o.organization_id, o.project_id, NULL, 'segment_lock', o.id,
                NULL, o.target_locale, o.version + 1, true)::sync_change_input
            FROM sync_old o
            WHERE EXISTS (SELECT 1 FROM organizations g WHERE g.id = o.organization_id)));
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

CREATE TRIGGER project_translations_sync_log_insert AFTER INSERT ON project_translations
    REFERENCING NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_translations();--> statement-breakpoint
CREATE TRIGGER project_translations_sync_log_update AFTER UPDATE ON project_translations
    REFERENCING OLD TABLE AS sync_old NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_translations();--> statement-breakpoint
CREATE TRIGGER project_translations_sync_log_delete AFTER DELETE ON project_translations
    REFERENCING OLD TABLE AS sync_old
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_translations();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_sync_log_insert AFTER INSERT ON project_translation_keys
    REFERENCING NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_translation_keys();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_sync_log_update AFTER UPDATE ON project_translation_keys
    REFERENCING OLD TABLE AS sync_old NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_translation_keys();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_sync_log_delete AFTER DELETE ON project_translation_keys
    REFERENCING OLD TABLE AS sync_old
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_translation_keys();--> statement-breakpoint
CREATE TRIGGER project_translation_comments_sync_log_insert AFTER INSERT ON project_translation_comments
    REFERENCING NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_translation_comments();--> statement-breakpoint
CREATE TRIGGER project_translation_comments_sync_log_update AFTER UPDATE ON project_translation_comments
    REFERENCING OLD TABLE AS sync_old NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_translation_comments();--> statement-breakpoint
CREATE TRIGGER project_translation_comments_sync_log_delete AFTER DELETE ON project_translation_comments
    REFERENCING OLD TABLE AS sync_old
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_translation_comments();--> statement-breakpoint
CREATE TRIGGER project_cat_segment_locks_sync_log_insert AFTER INSERT ON project_cat_segment_locks
    REFERENCING NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_cat_segment_locks();--> statement-breakpoint
CREATE TRIGGER project_cat_segment_locks_sync_log_update AFTER UPDATE ON project_cat_segment_locks
    REFERENCING OLD TABLE AS sync_old NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_cat_segment_locks();--> statement-breakpoint
CREATE TRIGGER project_cat_segment_locks_sync_log_delete AFTER DELETE ON project_cat_segment_locks
    REFERENCING OLD TABLE AS sync_old
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_project_cat_segment_locks();--> statement-breakpoint

-- A project or organization delete writes one reset marker with `deleted`, in place of a
-- tombstone per row. A project deleted with its organization is covered by the organization's.
CREATE OR REPLACE FUNCTION sync_log_scope_delete() RETURNS trigger AS $$
DECLARE
    operation text := nullif(current_setting('sync.operation_id', true), '');
BEGIN
    IF TG_TABLE_NAME = 'projects' THEN
        INSERT INTO sync_changes (organization_id, project_id, entity_kind, deleted, operation_id)
        SELECT o.organization_id, o.id, 'reset', true, operation
        FROM sync_old o
        WHERE EXISTS (SELECT 1 FROM organizations g WHERE g.id = o.organization_id);
    ELSE
        INSERT INTO sync_changes (organization_id, project_id, entity_kind, deleted, operation_id)
        SELECT o.id, NULL, 'reset', true, operation FROM sync_old o;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER projects_sync_log_delete AFTER DELETE ON projects
    REFERENCING OLD TABLE AS sync_old
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_scope_delete();--> statement-breakpoint
CREATE TRIGGER organizations_sync_log_delete AFTER DELETE ON organizations
    REFERENCING OLD TABLE AS sync_old
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_scope_delete();--> statement-breakpoint

-- Row triggers do not fire for TRUNCATE, so it would bypass the log. Refuse it.
CREATE OR REPLACE FUNCTION sync_block_truncate() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'TRUNCATE on synced table % bypasses sync_changes', TG_TABLE_NAME
        USING ERRCODE = 'feature_not_supported',
            HINT = 'Delete the rows, or delete the project or organization, so the change log sees it.';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER project_translations_block_truncate BEFORE TRUNCATE ON project_translations
    FOR EACH STATEMENT EXECUTE FUNCTION sync_block_truncate();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_block_truncate BEFORE TRUNCATE ON project_translation_keys
    FOR EACH STATEMENT EXECUTE FUNCTION sync_block_truncate();--> statement-breakpoint
CREATE TRIGGER project_translation_comments_block_truncate BEFORE TRUNCATE ON project_translation_comments
    FOR EACH STATEMENT EXECUTE FUNCTION sync_block_truncate();--> statement-breakpoint
CREATE TRIGGER project_cat_segment_locks_block_truncate BEFORE TRUNCATE ON project_cat_segment_locks
    FOR EACH STATEMENT EXECUTE FUNCTION sync_block_truncate();--> statement-breakpoint

-- Fire in sessions with session_replication_role = replica too, which skip ordinary triggers.
ALTER TABLE project_translations ENABLE ALWAYS TRIGGER project_translations_bump_version;--> statement-breakpoint
ALTER TABLE project_translations ENABLE ALWAYS TRIGGER project_translations_sync_log_insert;--> statement-breakpoint
ALTER TABLE project_translations ENABLE ALWAYS TRIGGER project_translations_sync_log_update;--> statement-breakpoint
ALTER TABLE project_translations ENABLE ALWAYS TRIGGER project_translations_sync_log_delete;--> statement-breakpoint
ALTER TABLE project_translations ENABLE ALWAYS TRIGGER project_translations_block_truncate;--> statement-breakpoint
ALTER TABLE project_translation_keys ENABLE ALWAYS TRIGGER project_translation_keys_bump_version;--> statement-breakpoint
ALTER TABLE project_translation_keys ENABLE ALWAYS TRIGGER project_translation_keys_sync_log_insert;--> statement-breakpoint
ALTER TABLE project_translation_keys ENABLE ALWAYS TRIGGER project_translation_keys_sync_log_update;--> statement-breakpoint
ALTER TABLE project_translation_keys ENABLE ALWAYS TRIGGER project_translation_keys_sync_log_delete;--> statement-breakpoint
ALTER TABLE project_translation_keys ENABLE ALWAYS TRIGGER project_translation_keys_block_truncate;--> statement-breakpoint
ALTER TABLE project_translation_comments ENABLE ALWAYS TRIGGER project_translation_comments_bump_version;--> statement-breakpoint
ALTER TABLE project_translation_comments ENABLE ALWAYS TRIGGER project_translation_comments_sync_log_insert;--> statement-breakpoint
ALTER TABLE project_translation_comments ENABLE ALWAYS TRIGGER project_translation_comments_sync_log_update;--> statement-breakpoint
ALTER TABLE project_translation_comments ENABLE ALWAYS TRIGGER project_translation_comments_sync_log_delete;--> statement-breakpoint
ALTER TABLE project_translation_comments ENABLE ALWAYS TRIGGER project_translation_comments_block_truncate;--> statement-breakpoint
ALTER TABLE project_cat_segment_locks ENABLE ALWAYS TRIGGER project_cat_segment_locks_bump_version;--> statement-breakpoint
ALTER TABLE project_cat_segment_locks ENABLE ALWAYS TRIGGER project_cat_segment_locks_sync_log_insert;--> statement-breakpoint
ALTER TABLE project_cat_segment_locks ENABLE ALWAYS TRIGGER project_cat_segment_locks_sync_log_update;--> statement-breakpoint
ALTER TABLE project_cat_segment_locks ENABLE ALWAYS TRIGGER project_cat_segment_locks_sync_log_delete;--> statement-breakpoint
ALTER TABLE project_cat_segment_locks ENABLE ALWAYS TRIGGER project_cat_segment_locks_block_truncate;--> statement-breakpoint
ALTER TABLE projects ENABLE ALWAYS TRIGGER projects_sync_log_delete;--> statement-breakpoint
ALTER TABLE organizations ENABLE ALWAYS TRIGGER organizations_sync_log_delete;--> statement-breakpoint

-- Retention: deletes up to batch_size log rows older than `retention`, records how far it got,
-- and clears the bookkeeping of finished transactions. Returns the log rows deleted.
CREATE OR REPLACE FUNCTION prune_sync_changes(retention interval, batch_size integer) RETURNS integer AS $$
DECLARE
    deleted_rows integer;
    horizon xid8;
BEGIN
    WITH doomed AS (
        SELECT c.seq FROM sync_changes c
        WHERE c.created_at < clock_timestamp() - retention
        LIMIT batch_size
    ), gone AS (
        DELETE FROM sync_changes c USING doomed d WHERE c.seq = d.seq RETURNING c.txid
    )
    SELECT count(*)::integer, max(txid) INTO deleted_rows, horizon FROM gone;

    IF deleted_rows > 0 THEN
        INSERT INTO sync_changes_retention AS r (id, pruned_through_txid, pruned_at)
        VALUES (true, horizon, clock_timestamp())
        ON CONFLICT (id) DO UPDATE SET
            pruned_through_txid = greatest(r.pruned_through_txid, excluded.pruned_through_txid),
            pruned_at = excluded.pruned_at;
    END IF;

    -- Unbounded: one small row per finished writing transaction, and a backlog would only grow.
    DELETE FROM sync_changes_tx_scopes s
    WHERE s.txid < pg_snapshot_xmin(pg_current_snapshot());
    RETURN deleted_rows;
END;
$$ LANGUAGE plpgsql;
