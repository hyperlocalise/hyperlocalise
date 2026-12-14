-- source_file.uploaded fires only for a version's first ingest (HL-1204). A re-ingest moves a
-- published version to pending with reingest_requested_at set and then back to ingested, and so
-- does the rollback when its enqueue fails. Neither is an upload, so a version that left pending
-- with reingest_requested_at set records no event. The ingest workflow skips upload automations
-- for the same runs.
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
        AND o.reingest_requested_at IS NULL
        AND content_change_events_wanted(n.organization_id, n.project_id, ARRAY['source_file.uploaded']);
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;
