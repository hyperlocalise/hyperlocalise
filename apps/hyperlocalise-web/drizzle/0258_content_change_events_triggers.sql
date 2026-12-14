-- Content change events for outbound webhooks (HL-1165). Triggers on source file versions,
-- strings (project_translation_keys) and translations write `content_change_events`, so go-svc,
-- the web app, the public API, jobs and imports all feed it without code changes. The content
-- change pump (src/lib/content-change-events) turns them into webhook deliveries and writes the
-- per-locale progress events (`file.translated`, `file.approved`, `project.translated`,
-- `project.approved`).
--
-- A change is logged only while an enabled endpoint of the workspace, for every project or for
-- this one, lists an event type the change can produce (its own type, or a progress type, since
-- string and translation changes move progress). Each trigger first checks that for the distinct
-- projects the statement touched and returns before joining or aggregating any row, so a
-- workspace without webhooks pays one scan of the statement's rows and one indexed lookup per
-- project.
--
-- String and translation events carry up to 100 IDs: one statement's changes are grouped per
-- project, branch, file (and locale) and cut into chunks of 100.

CREATE TYPE content_change_input AS (
    organization_id uuid,
    project_id text,
    branch_name text,
    file_id uuid,
    target_locale text,
    entity_id uuid,
    translation_key_id uuid
);--> statement-breakpoint

-- Progress event types, which every string and translation change may lead to.
CREATE OR REPLACE FUNCTION content_change_progress_event_types() RETURNS text[] AS $$
    SELECT ARRAY['file.translated', 'file.approved', 'project.translated', 'project.approved'];
$$ LANGUAGE sql IMMUTABLE;--> statement-breakpoint

-- Whether an enabled endpoint wants any of `types` for the project. A project that is gone (the
-- change is part of deleting it) wants nothing.
CREATE OR REPLACE FUNCTION content_change_events_wanted(org uuid, project text, types text[])
RETURNS boolean AS $$
    SELECT EXISTS (
        SELECT 1
        FROM webhook_endpoints e
        WHERE e.organization_id = org
            AND e.disabled_at IS NULL
            AND (e.project_id IS NULL OR e.project_id = project)
            AND e.event_types ?| types
    ) AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project AND p.organization_id = org);
$$ LANGUAGE sql STABLE;--> statement-breakpoint

-- Whether an enabled endpoint wants any of `types` for any of the projects, given as parallel
-- arrays of organization and project IDs (one statement's distinct projects).
CREATE OR REPLACE FUNCTION content_change_events_wanted_any(orgs uuid[], projects text[], types text[])
RETURNS boolean AS $$
    SELECT EXISTS (
        SELECT 1 FROM unnest(orgs, projects) AS s(organization_id, project_id)
        WHERE content_change_events_wanted(s.organization_id, s.project_id, types)
    );
$$ LANGUAGE sql STABLE;--> statement-breakpoint

-- Appends one statement's changes of one type, grouped by scope and cut into chunks of 100.
CREATE OR REPLACE FUNCTION content_change_events_append(event_type text, changes content_change_input[])
RETURNS void AS $$
DECLARE
    types text[] := ARRAY[event_type] || content_change_progress_event_types();
BEGIN
    IF cardinality(changes) = 0 THEN
        RETURN;
    END IF;
    WITH wanted AS (
        SELECT s.organization_id, s.project_id
        FROM (SELECT DISTINCT c.organization_id, c.project_id FROM unnest(changes) c) s
        WHERE content_change_events_wanted(s.organization_id, s.project_id, types)
    ),
    numbered AS (
        SELECT c.*,
            (row_number() OVER (
                PARTITION BY c.organization_id, c.project_id, c.branch_name, c.file_id, c.target_locale
                ORDER BY c.entity_id
            ) - 1) / 100 AS chunk
        FROM unnest(changes) c
        JOIN wanted w ON w.organization_id = c.organization_id AND w.project_id = c.project_id
    )
    INSERT INTO content_change_events (organization_id, project_id, type, branch_name,
        repository_source_file_id, target_locale, entity_ids, translation_key_ids)
    SELECT n.organization_id, n.project_id, event_type, n.branch_name, n.file_id, n.target_locale,
        array_agg(n.entity_id ORDER BY n.entity_id),
        CASE WHEN event_type LIKE 'translation.%'
            THEN array_agg(n.translation_key_id ORDER BY n.entity_id)
            ELSE '{}'::uuid[] END
    FROM numbered n
    GROUP BY n.organization_id, n.project_id, n.branch_name, n.file_id, n.target_locale, n.chunk;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- Strings: added, changed (source text, or hidden or shown, which moves progress), deleted.
CREATE OR REPLACE FUNCTION content_change_log_project_translation_keys() RETURNS trigger AS $$
DECLARE
    orgs uuid[];
    projects text[];
BEGIN
    IF TG_OP = 'DELETE' THEN
        SELECT array_agg(d.organization_id), array_agg(d.project_id) INTO orgs, projects
        FROM (SELECT DISTINCT o.organization_id, o.project_id FROM content_old o) d;
    ELSE
        SELECT array_agg(d.organization_id), array_agg(d.project_id) INTO orgs, projects
        FROM (SELECT DISTINCT n.organization_id, n.project_id FROM content_new n) d;
    END IF;
    IF orgs IS NULL OR NOT content_change_events_wanted_any(orgs, projects,
        ARRAY['string.added', 'string.updated', 'string.deleted'] || content_change_progress_event_types()) THEN
        RETURN NULL;
    END IF;
    IF TG_OP = 'INSERT' THEN
        PERFORM content_change_events_append('string.added', coalesce((
            SELECT array_agg(ROW(n.organization_id, n.project_id, n.branch_name,
                n.repository_source_file_id, NULL, n.id, NULL)::content_change_input)
            FROM content_new n), '{}'));
    ELSIF TG_OP = 'UPDATE' THEN
        PERFORM content_change_events_append('string.updated', coalesce((
            SELECT array_agg(ROW(n.organization_id, n.project_id, n.branch_name,
                n.repository_source_file_id, NULL, n.id, NULL)::content_change_input)
            FROM content_new n
            JOIN content_old o ON o.id = n.id
            WHERE n.source_text IS DISTINCT FROM o.source_text
                OR n.is_hidden IS DISTINCT FROM o.is_hidden), '{}'));
    ELSE
        PERFORM content_change_events_append('string.deleted', coalesce((
            SELECT array_agg(ROW(o.organization_id, o.project_id, o.branch_name,
                o.repository_source_file_id, NULL, o.id, NULL)::content_change_input)
            FROM content_old o), '{}'));
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- Translations: a move to approved is `translation.approved`; any other change of text or status
-- is `translation.updated`. A new row with no text (a placeholder) is neither. A deleted row with
-- text is `translation.deleted`, so a file or project that drops below 100% is checked again and
-- sends its progress event when it is complete once more. A translation deleted with its string
-- is left to `string.deleted`.
CREATE OR REPLACE FUNCTION content_change_log_project_translations() RETURNS trigger AS $$
DECLARE
    orgs uuid[];
    projects text[];
BEGIN
    IF TG_OP = 'DELETE' THEN
        SELECT array_agg(d.organization_id), array_agg(d.project_id) INTO orgs, projects
        FROM (SELECT DISTINCT o.organization_id, o.project_id FROM content_old o) d;
    ELSE
        SELECT array_agg(d.organization_id), array_agg(d.project_id) INTO orgs, projects
        FROM (SELECT DISTINCT n.organization_id, n.project_id FROM content_new n) d;
    END IF;
    IF orgs IS NULL OR NOT content_change_events_wanted_any(orgs, projects,
        ARRAY['translation.updated', 'translation.approved', 'translation.deleted']
            || content_change_progress_event_types()) THEN
        RETURN NULL;
    END IF;
    IF TG_OP = 'DELETE' THEN
        PERFORM content_change_events_append('translation.deleted', coalesce((
            SELECT array_agg(ROW(o.organization_id, o.project_id, k.branch_name,
                k.repository_source_file_id, o.target_locale, o.id, o.translation_key_id)::content_change_input)
            FROM content_old o
            JOIN project_translation_keys k ON k.id = o.translation_key_id
            WHERE btrim(o.text) <> ''), '{}'));
    ELSIF TG_OP = 'INSERT' THEN
        PERFORM content_change_events_append('translation.approved', coalesce((
            SELECT array_agg(ROW(n.organization_id, n.project_id, k.branch_name,
                k.repository_source_file_id, n.target_locale, n.id, n.translation_key_id)::content_change_input)
            FROM content_new n
            JOIN project_translation_keys k ON k.id = n.translation_key_id
            WHERE n.status = 'approved'), '{}'));
        PERFORM content_change_events_append('translation.updated', coalesce((
            SELECT array_agg(ROW(n.organization_id, n.project_id, k.branch_name,
                k.repository_source_file_id, n.target_locale, n.id, n.translation_key_id)::content_change_input)
            FROM content_new n
            JOIN project_translation_keys k ON k.id = n.translation_key_id
            WHERE n.status <> 'approved' AND btrim(n.text) <> ''), '{}'));
    ELSE
        PERFORM content_change_events_append('translation.approved', coalesce((
            SELECT array_agg(ROW(n.organization_id, n.project_id, k.branch_name,
                k.repository_source_file_id, n.target_locale, n.id, n.translation_key_id)::content_change_input)
            FROM content_new n
            JOIN content_old o ON o.id = n.id
            JOIN project_translation_keys k ON k.id = n.translation_key_id
            WHERE n.status = 'approved' AND o.status <> 'approved'), '{}'));
        PERFORM content_change_events_append('translation.updated', coalesce((
            SELECT array_agg(ROW(n.organization_id, n.project_id, k.branch_name,
                k.repository_source_file_id, n.target_locale, n.id, n.translation_key_id)::content_change_input)
            FROM content_new n
            JOIN content_old o ON o.id = n.id
            JOIN project_translation_keys k ON k.id = n.translation_key_id
            WHERE NOT (n.status = 'approved' AND o.status <> 'approved')
                AND (n.text IS DISTINCT FROM o.text OR n.status IS DISTINCT FROM o.status)), '{}'));
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- Source files: one event per version, once ingest has read its strings, so a receiver that
-- reacts to an upload sees the new strings.
CREATE OR REPLACE FUNCTION content_change_log_source_file_versions() RETURNS trigger AS $$
BEGIN
    INSERT INTO content_change_events (organization_id, project_id, type, branch_name,
        repository_source_file_id, source_file_version_id)
    SELECT n.organization_id, n.project_id, 'source_file.uploaded', f.branch_name,
        n.repository_source_file_id, n.id
    FROM content_new n
    JOIN content_old o ON o.id = n.id
    LEFT JOIN repository_source_files f ON f.id = n.repository_source_file_id
    WHERE n.ingest_state = 'ingested' AND o.ingest_state <> 'ingested'
        AND content_change_events_wanted(n.organization_id, n.project_id, ARRAY['source_file.uploaded']);
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

CREATE TRIGGER project_translation_keys_content_log_insert AFTER INSERT ON project_translation_keys
    REFERENCING NEW TABLE AS content_new
    FOR EACH STATEMENT EXECUTE FUNCTION content_change_log_project_translation_keys();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_content_log_update AFTER UPDATE ON project_translation_keys
    REFERENCING OLD TABLE AS content_old NEW TABLE AS content_new
    FOR EACH STATEMENT EXECUTE FUNCTION content_change_log_project_translation_keys();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_content_log_delete AFTER DELETE ON project_translation_keys
    REFERENCING OLD TABLE AS content_old
    FOR EACH STATEMENT EXECUTE FUNCTION content_change_log_project_translation_keys();--> statement-breakpoint
CREATE TRIGGER project_translations_content_log_insert AFTER INSERT ON project_translations
    REFERENCING NEW TABLE AS content_new
    FOR EACH STATEMENT EXECUTE FUNCTION content_change_log_project_translations();--> statement-breakpoint
CREATE TRIGGER project_translations_content_log_update AFTER UPDATE ON project_translations
    REFERENCING OLD TABLE AS content_old NEW TABLE AS content_new
    FOR EACH STATEMENT EXECUTE FUNCTION content_change_log_project_translations();--> statement-breakpoint
CREATE TRIGGER project_translations_content_log_delete AFTER DELETE ON project_translations
    REFERENCING OLD TABLE AS content_old
    FOR EACH STATEMENT EXECUTE FUNCTION content_change_log_project_translations();--> statement-breakpoint
CREATE TRIGGER repository_source_file_versions_content_log_update AFTER UPDATE ON repository_source_file_versions
    REFERENCING OLD TABLE AS content_old NEW TABLE AS content_new
    FOR EACH STATEMENT EXECUTE FUNCTION content_change_log_source_file_versions();
