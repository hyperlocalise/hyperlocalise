-- Comment and query events for outbound webhooks (HL-2511): `comment.added` for a comment on a
-- string, on a whole file or on a query, and `query.added`. Triggers write them to
-- `content_change_events` as 0258 and 0265 do for strings, so go-svc, the web app, the public API,
-- the agent and imports are all covered.
--
-- Like there, a change is logged only while an enabled endpoint lists its type, and each trigger
-- checks that for the statement's distinct projects before it joins any row. One statement's rows
-- are grouped by where they belong and cut into chunks of 100. `translation_key_ids` holds the
-- string of each entry, in the same order, and is empty for comments and queries without a string.
ALTER TABLE "content_change_events" ADD COLUMN "query_id" uuid;--> statement-breakpoint

-- The INSERT that logs one statement's new comments or queries. `source` is a SELECT over the
-- trigger's transition table yielding organization_id, project_id, branch_name, file_id,
-- target_locale, query_id, entity_id and translation_key_id; the trigger EXECUTEs the result,
-- since only the trigger function itself sees its transition table.
CREATE OR REPLACE FUNCTION content_change_events_discussion_insert_sql(event_type text, source text)
RETURNS text AS $$
    SELECT format($f$
        INSERT INTO content_change_events (organization_id, project_id, type, branch_name,
            repository_source_file_id, target_locale, query_id, entity_ids, translation_key_ids)
        SELECT n.organization_id, n.project_id, %1$L, n.branch_name, n.file_id, n.target_locale, n.query_id,
            array_agg(n.entity_id ORDER BY n.entity_id),
            CASE WHEN n.has_string
                THEN array_agg(n.translation_key_id ORDER BY n.entity_id)
                ELSE '{}'::uuid[] END
        FROM (
            SELECT c.*,
                c.translation_key_id IS NOT NULL AS has_string,
                (row_number() OVER (
                    PARTITION BY c.organization_id, c.project_id, c.branch_name, c.file_id,
                        c.target_locale, c.query_id, c.translation_key_id IS NOT NULL
                    ORDER BY c.entity_id
                ) - 1) / 100 AS chunk
            FROM (%2$s) c
            JOIN (
                SELECT s.organization_id, s.project_id
                FROM (SELECT DISTINCT d.organization_id, d.project_id FROM content_new d) s
                WHERE content_change_events_wanted(s.organization_id, s.project_id, ARRAY[%1$L])
            ) w ON w.organization_id = c.organization_id AND w.project_id = c.project_id
        ) n
        GROUP BY n.organization_id, n.project_id, n.branch_name, n.file_id, n.target_locale,
            n.query_id, n.has_string, n.chunk$f$,
        event_type, source);
$$ LANGUAGE sql IMMUTABLE;--> statement-breakpoint

-- Comments on a string or on a whole file.
CREATE OR REPLACE FUNCTION content_change_log_project_translation_comments() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM (SELECT DISTINCT n.organization_id, n.project_id FROM content_new n) d
        WHERE content_change_events_wanted(d.organization_id, d.project_id, ARRAY['comment.added'])
    ) THEN
        RETURN NULL;
    END IF;
    EXECUTE content_change_events_discussion_insert_sql('comment.added', $q$
        SELECT n.organization_id, n.project_id, coalesce(k.branch_name, f.branch_name) AS branch_name,
            coalesce(k.repository_source_file_id, f.id) AS file_id, n.target_locale,
            NULL::uuid AS query_id, n.id AS entity_id, k.id AS translation_key_id
        FROM content_new n
        LEFT JOIN project_translation_keys k ON k.id = n.translation_key_id
        LEFT JOIN repository_source_files f ON f.id = n.repository_source_file_id$q$);
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- Comments on a query. The language, file and string are those of the query.
CREATE OR REPLACE FUNCTION content_change_log_issue_sheet_comments() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM (SELECT DISTINCT n.organization_id, n.project_id FROM content_new n) d
        WHERE content_change_events_wanted(d.organization_id, d.project_id, ARRAY['comment.added'])
    ) THEN
        RETURN NULL;
    END IF;
    EXECUTE content_change_events_discussion_insert_sql('comment.added', $q$
        SELECT n.organization_id, n.project_id, k.branch_name, k.repository_source_file_id AS file_id,
            nullif(i.target_locale, '') AS target_locale, n.issue_id AS query_id, n.id AS entity_id,
            k.id AS translation_key_id
        FROM content_new n
        JOIN issue_sheet_issues i ON i.id = n.issue_id
        LEFT JOIN project_translation_keys k ON k.id = i.translation_key_id$q$);
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

CREATE OR REPLACE FUNCTION content_change_log_issue_sheet_issues() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM (SELECT DISTINCT n.organization_id, n.project_id FROM content_new n) d
        WHERE content_change_events_wanted(d.organization_id, d.project_id, ARRAY['query.added'])
    ) THEN
        RETURN NULL;
    END IF;
    EXECUTE content_change_events_discussion_insert_sql('query.added', $q$
        SELECT n.organization_id, n.project_id, k.branch_name, k.repository_source_file_id AS file_id,
            nullif(n.target_locale, '') AS target_locale, NULL::uuid AS query_id, n.id AS entity_id,
            k.id AS translation_key_id
        FROM content_new n
        LEFT JOIN project_translation_keys k ON k.id = n.translation_key_id$q$);
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

CREATE TRIGGER project_translation_comments_content_log_insert AFTER INSERT ON project_translation_comments
    REFERENCING NEW TABLE AS content_new
    FOR EACH STATEMENT EXECUTE FUNCTION content_change_log_project_translation_comments();--> statement-breakpoint
CREATE TRIGGER issue_sheet_comments_content_log_insert AFTER INSERT ON issue_sheet_comments
    REFERENCING NEW TABLE AS content_new
    FOR EACH STATEMENT EXECUTE FUNCTION content_change_log_issue_sheet_comments();--> statement-breakpoint
CREATE TRIGGER issue_sheet_issues_content_log_insert AFTER INSERT ON issue_sheet_issues
    REFERENCING NEW TABLE AS content_new
    FOR EACH STATEMENT EXECUTE FUNCTION content_change_log_issue_sheet_issues();
