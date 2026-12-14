-- Sync log triggers without arrays (HL-1179). The 0241 triggers copied every changed row into one
-- sync_change_input[] before applying the bulk threshold, so memory grew with the statement (an
-- array caps at 1 GB) and sync_changes_append rescanned the whole array once per project.
--
-- Now one trigger function reads the transition table twice in SQL: it first groups the
-- statement's rows per project, decides each project's fate (rows, reset marker, or nothing
-- because the transaction already reset it), then inserts the rows of the projects that log rows
-- straight from the transition table in one statement. A bulk write over the threshold groups
-- and writes one marker; it never copies its rows. The reader contract in 0241 is unchanged.

-- Applies the per-transaction threshold to one project's share of a statement. Returns whether
-- the statement logs its rows for the project; otherwise the project is reset (a marker covers
-- them) or was already reset in this transaction.
CREATE OR REPLACE FUNCTION sync_changes_admit_scope(
    scope_organization_id uuid,
    scope_project_id text,
    scope_rows integer,
    scope_mixed boolean,
    scope_branch_name text
) RETURNS boolean AS $$
DECLARE
    tx xid8 := pg_current_xact_id();
    threshold integer := sync_changes_reset_threshold();
    operation text := nullif(current_setting('sync.operation_id', true), '');
    state sync_changes_tx_scopes%ROWTYPE;
    found_state boolean;
    total integer;
    now_mixed boolean;
    marker_branch text;
BEGIN
    SELECT * INTO state FROM sync_changes_tx_scopes s WHERE s.txid = tx AND s.project_id = scope_project_id;
    found_state := FOUND;
    -- A scope this transaction already reset needs no more rows: its clients re-snapshot after
    -- the whole transaction.
    IF found_state AND (state.reset_project
        OR (NOT scope_mixed AND state.reset_branch IS NOT DISTINCT FROM scope_branch_name AND state.reset_branch IS NOT NULL)) THEN
        RETURN false;
    END IF;

    total := coalesce(state.logged, 0) + scope_rows;
    now_mixed := scope_mixed OR (found_state AND (state.mixed OR state.reset_branch IS NOT NULL
        OR (state.logged > 0 AND state.branch_name IS DISTINCT FROM scope_branch_name)));

    IF total > threshold THEN
        marker_branch := CASE WHEN now_mixed THEN NULL ELSE scope_branch_name END;
        -- Drop what this transaction logged for the scope; the marker covers it.
        DELETE FROM sync_changes c
        WHERE c.project_id = scope_project_id AND c.txid = tx AND c.entity_kind <> 'reset'
            AND (marker_branch IS NULL OR c.branch_name = marker_branch);
        INSERT INTO sync_changes (organization_id, project_id, branch_name, entity_kind, operation_id)
        VALUES (scope_organization_id, scope_project_id, marker_branch, 'reset', operation);
        INSERT INTO sync_changes_tx_scopes AS s (txid, project_id, logged, branch_name, mixed, reset_project, reset_branch)
        VALUES (tx, scope_project_id, 0, marker_branch, now_mixed, marker_branch IS NULL, marker_branch)
        ON CONFLICT (txid, project_id) DO UPDATE SET logged = 0, mixed = excluded.mixed,
            reset_project = excluded.reset_project, reset_branch = excluded.reset_branch;
        RETURN false;
    END IF;

    INSERT INTO sync_changes_tx_scopes AS s (txid, project_id, logged, branch_name, mixed)
    VALUES (tx, scope_project_id, total, scope_branch_name, now_mixed)
    ON CONFLICT (txid, project_id) DO UPDATE SET logged = excluded.logged,
        branch_name = coalesce(s.branch_name, excluded.branch_name), mixed = excluded.mixed;
    RETURN true;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- Statement-level AFTER trigger for every synced table. The per-table, per-operation SELECT
-- yields one log row per changed row in sync_changes column order; the transition tables
-- (sync_new, sync_old) are visible to EXECUTE inside the trigger function. Which rows are
-- logged, and their branch and tombstone rules, are the same as 0241's.
CREATE OR REPLACE FUNCTION sync_log_changes() RETURNS trigger AS $$
DECLARE
    source text;
    scope record;
    organization_ids uuid[] := '{}';
    project_ids text[] := '{}';
BEGIN
    IF TG_TABLE_NAME IN ('project_translations', 'project_translation_comments') THEN
        IF TG_OP = 'INSERT' THEN
            source := format($q$
                SELECT n.organization_id, n.project_id, k.branch_name, %L::text AS entity_kind, n.id AS entity_id,
                    n.translation_key_id, n.target_locale, n.version, false AS deleted
                FROM sync_new n LEFT JOIN project_translation_keys k ON k.id = n.translation_key_id$q$,
                CASE TG_TABLE_NAME WHEN 'project_translations' THEN 'translation' ELSE 'translation_comment' END);
        ELSIF TG_OP = 'UPDATE' THEN
            source := format($q$
                SELECT n.organization_id, n.project_id, k.branch_name, %L::text AS entity_kind, n.id AS entity_id,
                    n.translation_key_id, n.target_locale, n.version, false AS deleted
                FROM sync_new n JOIN sync_old o ON o.id = n.id
                    LEFT JOIN project_translation_keys k ON k.id = n.translation_key_id
                WHERE n.version IS DISTINCT FROM o.version$q$,
                CASE TG_TABLE_NAME WHEN 'project_translations' THEN 'translation' ELSE 'translation_comment' END);
        ELSE
            -- A cascaded tombstone finds no key: it is already gone.
            source := format($q$
                SELECT o.organization_id, o.project_id, k.branch_name, %L::text AS entity_kind, o.id AS entity_id,
                    o.translation_key_id, o.target_locale, o.version + 1 AS version, true AS deleted
                FROM sync_old o LEFT JOIN project_translation_keys k ON k.id = o.translation_key_id
                WHERE EXISTS (SELECT 1 FROM projects p WHERE p.id = o.project_id)
                    AND EXISTS (SELECT 1 FROM organizations g WHERE g.id = o.organization_id)$q$,
                CASE TG_TABLE_NAME WHEN 'project_translations' THEN 'translation' ELSE 'translation_comment' END);
        END IF;
    ELSIF TG_TABLE_NAME = 'project_translation_keys' THEN
        IF TG_OP = 'INSERT' THEN
            source := $q$
                SELECT n.organization_id, n.project_id, n.branch_name, 'translation_key'::text AS entity_kind,
                    n.id AS entity_id, n.id AS translation_key_id, NULL::text AS target_locale, n.version,
                    false AS deleted
                FROM sync_new n$q$;
        ELSIF TG_OP = 'UPDATE' THEN
            source := $q$
                SELECT n.organization_id, n.project_id, n.branch_name, 'translation_key'::text AS entity_kind,
                    n.id AS entity_id, n.id AS translation_key_id, NULL::text AS target_locale, n.version,
                    false AS deleted
                FROM sync_new n JOIN sync_old o ON o.id = n.id
                WHERE n.version IS DISTINCT FROM o.version$q$;
        ELSE
            source := $q$
                SELECT o.organization_id, o.project_id, o.branch_name, 'translation_key'::text AS entity_kind,
                    o.id AS entity_id, o.id AS translation_key_id, NULL::text AS target_locale,
                    o.version + 1 AS version, true AS deleted
                FROM sync_old o
                WHERE EXISTS (SELECT 1 FROM projects p WHERE p.id = o.project_id)
                    AND EXISTS (SELECT 1 FROM organizations g WHERE g.id = o.organization_id)$q$;
        END IF;
    ELSIF TG_TABLE_NAME = 'project_cat_segment_locks' THEN
        -- Segment locks have no branch, and project_id may name an external TMS project
        -- (`ext:crowdin:42`) with no projects row, so only an organization delete suppresses
        -- tombstones.
        IF TG_OP = 'INSERT' THEN
            source := $q$
                SELECT n.organization_id, n.project_id, NULL::text AS branch_name, 'segment_lock'::text AS entity_kind,
                    n.id AS entity_id, NULL::uuid AS translation_key_id, n.target_locale, n.version,
                    false AS deleted
                FROM sync_new n$q$;
        ELSIF TG_OP = 'UPDATE' THEN
            source := $q$
                SELECT n.organization_id, n.project_id, NULL::text AS branch_name, 'segment_lock'::text AS entity_kind,
                    n.id AS entity_id, NULL::uuid AS translation_key_id, n.target_locale, n.version,
                    false AS deleted
                FROM sync_new n JOIN sync_old o ON o.id = n.id
                WHERE n.version IS DISTINCT FROM o.version$q$;
        ELSE
            source := $q$
                SELECT o.organization_id, o.project_id, NULL::text AS branch_name, 'segment_lock'::text AS entity_kind,
                    o.id AS entity_id, NULL::uuid AS translation_key_id, o.target_locale,
                    o.version + 1 AS version, true AS deleted
                FROM sync_old o
                WHERE EXISTS (SELECT 1 FROM organizations g WHERE g.id = o.organization_id)$q$;
        END IF;
    ELSE
        RAISE EXCEPTION 'sync_log_changes does not log table %', TG_TABLE_NAME;
    END IF;

    FOR scope IN EXECUTE format($q$
        SELECT c.organization_id, c.project_id, count(*)::integer AS n,
            count(DISTINCT c.branch_name) > 1 OR count(c.branch_name) < count(*) AS mixed,
            min(c.branch_name) AS branch_name
        FROM (%s) c
        GROUP BY c.organization_id, c.project_id$q$, source)
    LOOP
        IF sync_changes_admit_scope(scope.organization_id, scope.project_id, scope.n, scope.mixed, scope.branch_name) THEN
            organization_ids := organization_ids || scope.organization_id;
            project_ids := project_ids || scope.project_id;
        END IF;
    END LOOP;

    IF cardinality(project_ids) > 0 THEN
        EXECUTE format($q$
            INSERT INTO sync_changes (organization_id, project_id, branch_name, entity_kind, entity_id,
                translation_key_id, target_locale, version, deleted, operation_id)
            SELECT c.organization_id, c.project_id, c.branch_name, c.entity_kind, c.entity_id,
                c.translation_key_id, c.target_locale, c.version, c.deleted, $3
            FROM (%s) c
            JOIN unnest($1::uuid[], $2::text[]) AS s(organization_id, project_id)
                ON s.organization_id = c.organization_id AND s.project_id = c.project_id$q$, source)
        USING organization_ids, project_ids, nullif(current_setting('sync.operation_id', true), '');
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

DROP TRIGGER project_translations_sync_log_insert ON project_translations;--> statement-breakpoint
DROP TRIGGER project_translations_sync_log_update ON project_translations;--> statement-breakpoint
DROP TRIGGER project_translations_sync_log_delete ON project_translations;--> statement-breakpoint
DROP TRIGGER project_translation_keys_sync_log_insert ON project_translation_keys;--> statement-breakpoint
DROP TRIGGER project_translation_keys_sync_log_update ON project_translation_keys;--> statement-breakpoint
DROP TRIGGER project_translation_keys_sync_log_delete ON project_translation_keys;--> statement-breakpoint
DROP TRIGGER project_translation_comments_sync_log_insert ON project_translation_comments;--> statement-breakpoint
DROP TRIGGER project_translation_comments_sync_log_update ON project_translation_comments;--> statement-breakpoint
DROP TRIGGER project_translation_comments_sync_log_delete ON project_translation_comments;--> statement-breakpoint
DROP TRIGGER project_cat_segment_locks_sync_log_insert ON project_cat_segment_locks;--> statement-breakpoint
DROP TRIGGER project_cat_segment_locks_sync_log_update ON project_cat_segment_locks;--> statement-breakpoint
DROP TRIGGER project_cat_segment_locks_sync_log_delete ON project_cat_segment_locks;--> statement-breakpoint

CREATE TRIGGER project_translations_sync_log_insert AFTER INSERT ON project_translations
    REFERENCING NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint
CREATE TRIGGER project_translations_sync_log_update AFTER UPDATE ON project_translations
    REFERENCING OLD TABLE AS sync_old NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint
CREATE TRIGGER project_translations_sync_log_delete AFTER DELETE ON project_translations
    REFERENCING OLD TABLE AS sync_old
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_sync_log_insert AFTER INSERT ON project_translation_keys
    REFERENCING NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_sync_log_update AFTER UPDATE ON project_translation_keys
    REFERENCING OLD TABLE AS sync_old NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_sync_log_delete AFTER DELETE ON project_translation_keys
    REFERENCING OLD TABLE AS sync_old
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint
CREATE TRIGGER project_translation_comments_sync_log_insert AFTER INSERT ON project_translation_comments
    REFERENCING NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint
CREATE TRIGGER project_translation_comments_sync_log_update AFTER UPDATE ON project_translation_comments
    REFERENCING OLD TABLE AS sync_old NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint
CREATE TRIGGER project_translation_comments_sync_log_delete AFTER DELETE ON project_translation_comments
    REFERENCING OLD TABLE AS sync_old
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint
CREATE TRIGGER project_cat_segment_locks_sync_log_insert AFTER INSERT ON project_cat_segment_locks
    REFERENCING NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint
CREATE TRIGGER project_cat_segment_locks_sync_log_update AFTER UPDATE ON project_cat_segment_locks
    REFERENCING OLD TABLE AS sync_old NEW TABLE AS sync_new
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint
CREATE TRIGGER project_cat_segment_locks_sync_log_delete AFTER DELETE ON project_cat_segment_locks
    REFERENCING OLD TABLE AS sync_old
    FOR EACH STATEMENT EXECUTE FUNCTION sync_log_changes();--> statement-breakpoint

-- Fire in sessions with session_replication_role = replica too, which skip ordinary triggers.
ALTER TABLE project_translations ENABLE ALWAYS TRIGGER project_translations_sync_log_insert;--> statement-breakpoint
ALTER TABLE project_translations ENABLE ALWAYS TRIGGER project_translations_sync_log_update;--> statement-breakpoint
ALTER TABLE project_translations ENABLE ALWAYS TRIGGER project_translations_sync_log_delete;--> statement-breakpoint
ALTER TABLE project_translation_keys ENABLE ALWAYS TRIGGER project_translation_keys_sync_log_insert;--> statement-breakpoint
ALTER TABLE project_translation_keys ENABLE ALWAYS TRIGGER project_translation_keys_sync_log_update;--> statement-breakpoint
ALTER TABLE project_translation_keys ENABLE ALWAYS TRIGGER project_translation_keys_sync_log_delete;--> statement-breakpoint
ALTER TABLE project_translation_comments ENABLE ALWAYS TRIGGER project_translation_comments_sync_log_insert;--> statement-breakpoint
ALTER TABLE project_translation_comments ENABLE ALWAYS TRIGGER project_translation_comments_sync_log_update;--> statement-breakpoint
ALTER TABLE project_translation_comments ENABLE ALWAYS TRIGGER project_translation_comments_sync_log_delete;--> statement-breakpoint
ALTER TABLE project_cat_segment_locks ENABLE ALWAYS TRIGGER project_cat_segment_locks_sync_log_insert;--> statement-breakpoint
ALTER TABLE project_cat_segment_locks ENABLE ALWAYS TRIGGER project_cat_segment_locks_sync_log_update;--> statement-breakpoint
ALTER TABLE project_cat_segment_locks ENABLE ALWAYS TRIGGER project_cat_segment_locks_sync_log_delete;--> statement-breakpoint

DROP FUNCTION sync_log_project_translations();--> statement-breakpoint
DROP FUNCTION sync_log_project_translation_keys();--> statement-breakpoint
DROP FUNCTION sync_log_project_translation_comments();--> statement-breakpoint
DROP FUNCTION sync_log_project_cat_segment_locks();--> statement-breakpoint
DROP FUNCTION sync_changes_append(sync_change_input[]);--> statement-breakpoint
DROP TYPE sync_change_input;
