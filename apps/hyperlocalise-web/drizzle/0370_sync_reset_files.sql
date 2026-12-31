-- Reset markers name the files and languages a bulk write changed, so that a large import or
-- pre-translation makes only the editors of those files load again. Before, a marker covered the
-- whole project (or branch), and everyone in it reloaded every file they had open.
--
-- Null means any file or any language: a write to segment locks, one that touches more than 200
-- files, and every marker written before this migration. A reader that does not know the columns
-- resets the whole project, as before, so the gateway may deploy before or after this.
ALTER TABLE "sync_changes" ADD COLUMN "reset_file_ids" uuid[];--> statement-breakpoint
ALTER TABLE "sync_changes" ADD COLUMN "reset_locales" text[];--> statement-breakpoint
-- What the transaction has changed so far. Null means any, as on the rows that are there now.
ALTER TABLE sync_changes_tx_scopes ADD COLUMN file_ids uuid[];--> statement-breakpoint
ALTER TABLE sync_changes_tx_scopes ADD COLUMN locales text[];--> statement-breakpoint

-- Applies the per-transaction threshold to one project's share of a statement, as 0261's did, and
-- keeps the files and languages the transaction changed. The old function stays, because a write that
-- runs while this is applied may still call it; a later migration can drop it.
CREATE FUNCTION sync_changes_admit_scope(
    scope_organization_id uuid,
    scope_project_id text,
    scope_rows integer,
    scope_mixed boolean,
    scope_branch_name text,
    -- The files and languages of the statement's rows. Null means any.
    scope_file_ids uuid[],
    scope_locales text[]
) RETURNS boolean AS $$
DECLARE
    tx xid8 := pg_current_xact_id();
    threshold integer := sync_changes_reset_threshold();
    -- A marker that names more files than this covers every file instead.
    max_files constant integer := 200;
    operation text := nullif(current_setting('sync.operation_id', true), '');
    state sync_changes_tx_scopes%ROWTYPE;
    found_state boolean;
    total integer;
    now_mixed boolean;
    marker_branch text;
    all_file_ids uuid[] := scope_file_ids;
    all_locales text[] := scope_locales;
BEGIN
    SELECT * INTO state FROM sync_changes_tx_scopes s WHERE s.txid = tx AND s.project_id = scope_project_id;
    found_state := FOUND;
    -- What the whole transaction changed so far. A null on either side stays null: any.
    IF found_state THEN
        all_file_ids := CASE WHEN scope_file_ids <@ state.file_ids THEN state.file_ids
            WHEN scope_file_ids IS NOT NULL AND state.file_ids IS NOT NULL THEN
                ARRAY(SELECT unnest(state.file_ids) UNION SELECT unnest(scope_file_ids)) END;
        all_locales := CASE WHEN scope_locales <@ state.locales THEN state.locales
            WHEN scope_locales IS NOT NULL AND state.locales IS NOT NULL THEN
                ARRAY(SELECT unnest(state.locales) UNION SELECT unnest(scope_locales)) END;
    END IF;
    IF cardinality(all_file_ids) > max_files THEN
        all_file_ids := NULL;
    END IF;

    -- A scope this transaction already reset needs no more rows: its clients re-snapshot after
    -- the whole transaction. Its marker must name the files and languages of these rows too.
    IF found_state AND (state.reset_project
        OR (NOT scope_mixed AND state.reset_branch IS NOT DISTINCT FROM scope_branch_name AND state.reset_branch IS NOT NULL)) THEN
        IF all_file_ids IS DISTINCT FROM state.file_ids OR all_locales IS DISTINCT FROM state.locales THEN
            UPDATE sync_changes_tx_scopes s SET file_ids = all_file_ids, locales = all_locales
            WHERE s.txid = tx AND s.project_id = scope_project_id;
            UPDATE sync_changes c SET reset_file_ids = all_file_ids, reset_locales = all_locales
            WHERE c.project_id = scope_project_id AND c.txid = tx AND c.entity_kind = 'reset'
                AND c.reset_family = 'editor' AND NOT c.deleted;
        END IF;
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
        INSERT INTO sync_changes (organization_id, project_id, branch_name, entity_kind, operation_id,
            reset_file_ids, reset_locales)
        VALUES (scope_organization_id, scope_project_id, marker_branch, 'reset', operation,
            all_file_ids, all_locales);
        INSERT INTO sync_changes_tx_scopes AS s (txid, project_id, logged, branch_name, mixed, reset_project, reset_branch,
            file_ids, locales)
        VALUES (tx, scope_project_id, 0, marker_branch, now_mixed, marker_branch IS NULL, marker_branch,
            all_file_ids, all_locales)
        ON CONFLICT (txid, project_id) DO UPDATE SET logged = 0, mixed = excluded.mixed,
            reset_project = excluded.reset_project, reset_branch = excluded.reset_branch,
            file_ids = excluded.file_ids, locales = excluded.locales;
        RETURN false;
    END IF;

    INSERT INTO sync_changes_tx_scopes AS s (txid, project_id, logged, branch_name, mixed, file_ids, locales)
    VALUES (tx, scope_project_id, total, scope_branch_name, now_mixed, all_file_ids, all_locales)
    ON CONFLICT (txid, project_id) DO UPDATE SET logged = excluded.logged,
        branch_name = coalesce(s.branch_name, excluded.branch_name), mixed = excluded.mixed,
        file_ids = excluded.file_ids, locales = excluded.locales;
    RETURN true;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- As 0261's, with the file of each row.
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
                    n.translation_key_id, n.target_locale, n.version, false AS deleted,
                    k.repository_source_file_id AS file_id, NULL::uuid AS previous_file_id
                FROM sync_new n LEFT JOIN project_translation_keys k ON k.id = n.translation_key_id$q$,
                CASE TG_TABLE_NAME WHEN 'project_translations' THEN 'translation' ELSE 'translation_comment' END);
        ELSIF TG_OP = 'UPDATE' THEN
            source := format($q$
                SELECT n.organization_id, n.project_id, k.branch_name, %L::text AS entity_kind, n.id AS entity_id,
                    n.translation_key_id, n.target_locale, n.version, false AS deleted,
                    k.repository_source_file_id AS file_id, NULL::uuid AS previous_file_id
                FROM sync_new n JOIN sync_old o ON o.id = n.id
                    LEFT JOIN project_translation_keys k ON k.id = n.translation_key_id
                WHERE n.version IS DISTINCT FROM o.version$q$,
                CASE TG_TABLE_NAME WHEN 'project_translations' THEN 'translation' ELSE 'translation_comment' END);
        ELSE
            -- A cascaded tombstone finds no key: it is already gone. The delete of the key, in the
            -- same transaction, names the file.
            source := format($q$
                SELECT o.organization_id, o.project_id, k.branch_name, %L::text AS entity_kind, o.id AS entity_id,
                    o.translation_key_id, o.target_locale, o.version + 1 AS version, true AS deleted,
                    k.repository_source_file_id AS file_id, NULL::uuid AS previous_file_id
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
                    false AS deleted, n.repository_source_file_id AS file_id, NULL::uuid AS previous_file_id
                FROM sync_new n$q$;
        ELSIF TG_OP = 'UPDATE' THEN
            source := $q$
                SELECT n.organization_id, n.project_id, n.branch_name, 'translation_key'::text AS entity_kind,
                    n.id AS entity_id, n.id AS translation_key_id, NULL::text AS target_locale, n.version,
                    false AS deleted, n.repository_source_file_id AS file_id,
                    o.repository_source_file_id AS previous_file_id
                FROM sync_new n JOIN sync_old o ON o.id = n.id
                WHERE n.version IS DISTINCT FROM o.version$q$;
        ELSE
            source := $q$
                SELECT o.organization_id, o.project_id, o.branch_name, 'translation_key'::text AS entity_kind,
                    o.id AS entity_id, o.id AS translation_key_id, NULL::text AS target_locale,
                    o.version + 1 AS version, true AS deleted, o.repository_source_file_id AS file_id,
                    NULL::uuid AS previous_file_id
                FROM sync_old o
                WHERE EXISTS (SELECT 1 FROM projects p WHERE p.id = o.project_id)
                    AND EXISTS (SELECT 1 FROM organizations g WHERE g.id = o.organization_id)$q$;
        END IF;
    ELSIF TG_TABLE_NAME = 'project_cat_segment_locks' THEN
        -- Segment locks have no branch, and project_id may name an external TMS project
        -- (`ext:crowdin:42`) with no projects row, so only an organization delete suppresses
        -- tombstones. Nor do they have a file id, so a marker for them covers every file.
        IF TG_OP = 'INSERT' THEN
            source := $q$
                SELECT n.organization_id, n.project_id, NULL::text AS branch_name, 'segment_lock'::text AS entity_kind,
                    n.id AS entity_id, NULL::uuid AS translation_key_id, n.target_locale, n.version,
                    false AS deleted, NULL::uuid AS file_id, NULL::uuid AS previous_file_id
                FROM sync_new n$q$;
        ELSIF TG_OP = 'UPDATE' THEN
            source := $q$
                SELECT n.organization_id, n.project_id, NULL::text AS branch_name, 'segment_lock'::text AS entity_kind,
                    n.id AS entity_id, NULL::uuid AS translation_key_id, n.target_locale, n.version,
                    false AS deleted, NULL::uuid AS file_id, NULL::uuid AS previous_file_id
                FROM sync_new n JOIN sync_old o ON o.id = n.id
                WHERE n.version IS DISTINCT FROM o.version$q$;
        ELSE
            source := $q$
                SELECT o.organization_id, o.project_id, NULL::text AS branch_name, 'segment_lock'::text AS entity_kind,
                    o.id AS entity_id, NULL::uuid AS translation_key_id, o.target_locale,
                    o.version + 1 AS version, true AS deleted, NULL::uuid AS file_id, NULL::uuid AS previous_file_id
                FROM sync_old o
                WHERE EXISTS (SELECT 1 FROM organizations g WHERE g.id = o.organization_id)$q$;
        END IF;
    ELSE
        RAISE EXCEPTION 'sync_log_changes does not log table %', TG_TABLE_NAME;
    END IF;

    -- Grouping by file and language first keeps this one pass over the rows, however many there are.
    FOR scope IN EXECUTE format($q$
        SELECT p.organization_id, p.project_id, sum(p.n)::integer AS n,
            count(DISTINCT p.branch_name) > 1 OR count(p.branch_name) < count(*) AS mixed,
            min(p.branch_name) AS branch_name,
            coalesce(array_agg(DISTINCT p.file_id) FILTER (WHERE p.file_id IS NOT NULL), '{}')
                || coalesce(array_agg(DISTINCT p.previous_file_id)
                    FILTER (WHERE p.previous_file_id IS DISTINCT FROM p.file_id AND p.previous_file_id IS NOT NULL), '{}') AS file_ids,
            CASE WHEN count(p.target_locale) = count(*) THEN array_agg(DISTINCT p.target_locale) END AS locales
        FROM (
            SELECT c.organization_id, c.project_id, c.branch_name, c.file_id, c.previous_file_id, c.target_locale,
                count(*) AS n
            FROM (%s) c
            GROUP BY c.organization_id, c.project_id, c.branch_name, c.file_id, c.previous_file_id, c.target_locale
        ) p
        GROUP BY p.organization_id, p.project_id$q$, source)
    LOOP
        IF sync_changes_admit_scope(scope.organization_id, scope.project_id, scope.n, scope.mixed, scope.branch_name,
            CASE WHEN TG_TABLE_NAME <> 'project_cat_segment_locks' THEN scope.file_ids END, scope.locales) THEN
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
$$ LANGUAGE plpgsql;
