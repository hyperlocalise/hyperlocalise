-- Content change triggers without arrays (HL-1205). The 0258 string and translation triggers
-- copied every changed row of a statement into one content_change_input[] once a webhook wanted
-- the project's events, and content_change_events_append read that array twice. Memory grew with
-- the statement and an array caps at 1 GB, so a bulk import, merge or status update could fail
-- the user's write.
--
-- Now each trigger checks the statement's distinct projects straight from the transition table,
-- then runs one INSERT ... SELECT per event type that reads the transition table directly, as
-- 0261 does for the sync log. Which rows are logged, the wanted check per event type and the
-- chunks of 100 IDs are the same as 0258's.

-- The INSERT that logs one statement's changes of one type. `source` is a SELECT over the
-- trigger's transition tables yielding organization_id, project_id, branch_name, file_id,
-- target_locale, entity_id and translation_key_id; the trigger EXECUTEs the result, since only
-- the trigger function itself sees its transition tables. Changes are kept only for projects
-- that want the type or a progress type, grouped by scope and cut into chunks of 100.
CREATE OR REPLACE FUNCTION content_change_events_insert_sql(event_type text, source text)
RETURNS text AS $$
    SELECT format($f$
        INSERT INTO content_change_events (organization_id, project_id, type, branch_name,
            repository_source_file_id, target_locale, entity_ids, translation_key_ids)
        SELECT n.organization_id, n.project_id, %1$L, n.branch_name, n.file_id, n.target_locale,
            array_agg(n.entity_id ORDER BY n.entity_id), %3$s
        FROM (
            SELECT c.*,
                (row_number() OVER (
                    PARTITION BY c.organization_id, c.project_id, c.branch_name, c.file_id, c.target_locale
                    ORDER BY c.entity_id
                ) - 1) / 100 AS chunk
            FROM (%2$s) c
            JOIN (
                SELECT s.organization_id, s.project_id
                FROM (SELECT DISTINCT d.organization_id, d.project_id FROM (%2$s) d) s
                WHERE content_change_events_wanted(s.organization_id, s.project_id,
                    ARRAY[%1$L] || content_change_progress_event_types())
            ) w ON w.organization_id = c.organization_id AND w.project_id = c.project_id
        ) n
        GROUP BY n.organization_id, n.project_id, n.branch_name, n.file_id, n.target_locale, n.chunk$f$,
        event_type, source,
        CASE WHEN event_type LIKE 'translation.%'
            THEN 'array_agg(n.translation_key_id ORDER BY n.entity_id)'
            ELSE '''{}''::uuid[]' END);
$$ LANGUAGE sql IMMUTABLE;--> statement-breakpoint

-- Strings: added, changed (source text, or hidden or shown, which moves progress), deleted.
CREATE OR REPLACE FUNCTION content_change_log_project_translation_keys() RETURNS trigger AS $$
DECLARE
    types text[] := ARRAY['string.added', 'string.updated', 'string.deleted'] || content_change_progress_event_types();
    wanted boolean;
BEGIN
    IF TG_OP = 'DELETE' THEN
        SELECT EXISTS (
            SELECT 1 FROM (SELECT DISTINCT o.organization_id, o.project_id FROM content_old o) d
            WHERE content_change_events_wanted(d.organization_id, d.project_id, types)
        ) INTO wanted;
    ELSE
        SELECT EXISTS (
            SELECT 1 FROM (SELECT DISTINCT n.organization_id, n.project_id FROM content_new n) d
            WHERE content_change_events_wanted(d.organization_id, d.project_id, types)
        ) INTO wanted;
    END IF;
    IF NOT wanted THEN
        RETURN NULL;
    END IF;
    IF TG_OP = 'INSERT' THEN
        EXECUTE content_change_events_insert_sql('string.added', $q$
            SELECT n.organization_id, n.project_id, n.branch_name, n.repository_source_file_id AS file_id,
                NULL::text AS target_locale, n.id AS entity_id, NULL::uuid AS translation_key_id
            FROM content_new n$q$);
    ELSIF TG_OP = 'UPDATE' THEN
        EXECUTE content_change_events_insert_sql('string.updated', $q$
            SELECT n.organization_id, n.project_id, n.branch_name, n.repository_source_file_id AS file_id,
                NULL::text AS target_locale, n.id AS entity_id, NULL::uuid AS translation_key_id
            FROM content_new n
            JOIN content_old o ON o.id = n.id
            WHERE n.source_text IS DISTINCT FROM o.source_text
                OR n.is_hidden IS DISTINCT FROM o.is_hidden$q$);
    ELSE
        EXECUTE content_change_events_insert_sql('string.deleted', $q$
            SELECT o.organization_id, o.project_id, o.branch_name, o.repository_source_file_id AS file_id,
                NULL::text AS target_locale, o.id AS entity_id, NULL::uuid AS translation_key_id
            FROM content_old o$q$);
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- Translations: a move to approved is `translation.approved`; any other change of text or status
-- is `translation.updated`. A new row with no text (a placeholder) is neither. A deleted row with
-- text is `translation.deleted`. A translation deleted with its string is left to
-- `string.deleted`.
CREATE OR REPLACE FUNCTION content_change_log_project_translations() RETURNS trigger AS $$
DECLARE
    types text[] := ARRAY['translation.updated', 'translation.approved', 'translation.deleted']
        || content_change_progress_event_types();
    wanted boolean;
BEGIN
    IF TG_OP = 'DELETE' THEN
        SELECT EXISTS (
            SELECT 1 FROM (SELECT DISTINCT o.organization_id, o.project_id FROM content_old o) d
            WHERE content_change_events_wanted(d.organization_id, d.project_id, types)
        ) INTO wanted;
    ELSE
        SELECT EXISTS (
            SELECT 1 FROM (SELECT DISTINCT n.organization_id, n.project_id FROM content_new n) d
            WHERE content_change_events_wanted(d.organization_id, d.project_id, types)
        ) INTO wanted;
    END IF;
    IF NOT wanted THEN
        RETURN NULL;
    END IF;
    IF TG_OP = 'DELETE' THEN
        EXECUTE content_change_events_insert_sql('translation.deleted', $q$
            SELECT o.organization_id, o.project_id, k.branch_name, k.repository_source_file_id AS file_id,
                o.target_locale, o.id AS entity_id, o.translation_key_id
            FROM content_old o
            JOIN project_translation_keys k ON k.id = o.translation_key_id
            WHERE btrim(o.text) <> ''$q$);
    ELSIF TG_OP = 'INSERT' THEN
        EXECUTE content_change_events_insert_sql('translation.approved', $q$
            SELECT n.organization_id, n.project_id, k.branch_name, k.repository_source_file_id AS file_id,
                n.target_locale, n.id AS entity_id, n.translation_key_id
            FROM content_new n
            JOIN project_translation_keys k ON k.id = n.translation_key_id
            WHERE n.status = 'approved'$q$);
        EXECUTE content_change_events_insert_sql('translation.updated', $q$
            SELECT n.organization_id, n.project_id, k.branch_name, k.repository_source_file_id AS file_id,
                n.target_locale, n.id AS entity_id, n.translation_key_id
            FROM content_new n
            JOIN project_translation_keys k ON k.id = n.translation_key_id
            WHERE n.status <> 'approved' AND btrim(n.text) <> ''$q$);
    ELSE
        EXECUTE content_change_events_insert_sql('translation.approved', $q$
            SELECT n.organization_id, n.project_id, k.branch_name, k.repository_source_file_id AS file_id,
                n.target_locale, n.id AS entity_id, n.translation_key_id
            FROM content_new n
            JOIN content_old o ON o.id = n.id
            JOIN project_translation_keys k ON k.id = n.translation_key_id
            WHERE n.status = 'approved' AND o.status <> 'approved'$q$);
        EXECUTE content_change_events_insert_sql('translation.updated', $q$
            SELECT n.organization_id, n.project_id, k.branch_name, k.repository_source_file_id AS file_id,
                n.target_locale, n.id AS entity_id, n.translation_key_id
            FROM content_new n
            JOIN content_old o ON o.id = n.id
            JOIN project_translation_keys k ON k.id = n.translation_key_id
            WHERE NOT (n.status = 'approved' AND o.status <> 'approved')
                AND (n.text IS DISTINCT FROM o.text OR n.status IS DISTINCT FROM o.status)$q$);
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

DROP FUNCTION content_change_events_append(text, content_change_input[]);--> statement-breakpoint
DROP FUNCTION content_change_events_wanted_any(uuid[], text[], text[]);--> statement-breakpoint
DROP TYPE content_change_input;
