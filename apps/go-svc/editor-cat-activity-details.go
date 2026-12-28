package main

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// editorCatActivityItem is an activity entry with what the file's history shows beside it. The
// extra fields are only there with include=details, and only where they are known.
type editorCatActivityItem struct {
	activityLogListItem
	FileVersion *editorCatActivityFileVersion `json:"fileVersion,omitempty"`
	String      *editorCatActivityString      `json:"string,omitempty"`
	TextChange  *editorCatActivityTextChange  `json:"textChange,omitempty"`
}

// editorCatActivityFileVersion is the source file version an upload or a sync stored.
type editorCatActivityFileVersion struct {
	StoredFileID  string  `json:"storedFileId"`
	UploadSurface *string `json:"uploadSurface"`
	CommitSHA     *string `json:"commitSha"`
	IngestState   string  `json:"ingestState"`
	// IsCurrent marks the version that the file's strings are read from.
	IsCurrent bool `json:"isCurrent"`
	// Changes is null until the version is read, and for versions from before it was counted.
	Changes *editorCatActivityStringCounts `json:"changes"`
}

type editorCatActivityStringCounts struct {
	Added   int `json:"added"`
	Changed int `json:"changed"`
	Removed int `json:"removed"`
}

type editorCatActivityString struct {
	Key        string `json:"key"`
	SourceText string `json:"sourceText"`
}

// editorCatActivityTextChange is what a save wrote. Before is null for a first translation.
type editorCatActivityTextChange struct {
	Before *string `json:"before"`
	After  string  `json:"after"`
}

// addEditorCatActivityDetails looks up what the entries name by id: the file version of an
// upload, the string of a change to one, and the texts of a save.
func (api *editorCatAPI) addEditorCatActivityDetails(ctx context.Context, organizationID, projectID string, items []editorCatActivityItem) error {
	if err := api.addActivityFileVersions(ctx, organizationID, projectID, items); err != nil {
		return err
	}
	if err := api.addActivityStrings(ctx, organizationID, projectID, items); err != nil {
		return err
	}
	return api.addActivityTextChanges(ctx, organizationID, projectID, items)
}

func (api *editorCatAPI) addActivityFileVersions(ctx context.Context, organizationID, projectID string, items []editorCatActivityItem) error {
	ids := []string{}
	for _, item := range items {
		if id := activityLogPayloadUUID(item.Payload, "versionId"); id != "" {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	// to_jsonb reads string_changes, so this still works on a database without the column.
	rows, err := api.Pool.Query(ctx, `
        select v.id::text, v.stored_file_id, v.upload_surface, v.commit_sha, v.ingest_state::text,
            f.reconciled_source_file_version_id is not distinct from v.id, to_jsonb(v)->'string_changes'
        from repository_source_file_versions v
        join repository_source_files f on f.id = v.repository_source_file_id
        where v.organization_id = $1 and v.project_id = $2 and v.id = any($3::uuid[])`,
		organizationID, projectID, ids)
	if err != nil {
		return fmt.Errorf("load activity file versions: %w", err)
	}
	versions := map[string]*editorCatActivityFileVersion{}
	var id string
	var version editorCatActivityFileVersion
	var changes []byte
	if _, err := pgx.ForEachRow(rows, []any{&id, &version.StoredFileID, &version.UploadSurface, &version.CommitSHA, &version.IngestState, &version.IsCurrent, &changes}, func() error {
		view := version
		view.Changes = nil
		if len(changes) > 0 {
			if err := json.Unmarshal(changes, &view.Changes); err != nil {
				return err
			}
		}
		versions[id] = &view
		return nil
	}); err != nil {
		return fmt.Errorf("read activity file versions: %w", err)
	}
	for i := range items {
		items[i].FileVersion = versions[canonicalEditorCatID(activityLogPayloadUUID(items[i].Payload, "versionId"))]
	}
	return nil
}

func (api *editorCatAPI) addActivityStrings(ctx context.Context, organizationID, projectID string, items []editorCatActivityItem) error {
	ids := []string{}
	for _, item := range items {
		if id := activityLogPayloadUUID(item.Payload, "segmentId"); id != "" {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := api.Pool.Query(ctx, `
        select k.id::text, k.key, k.source_text
        from project_translation_keys k
        where k.organization_id = $1 and k.project_id = $2 and k.id = any($3::uuid[])`,
		organizationID, projectID, ids)
	if err != nil {
		return fmt.Errorf("load activity strings: %w", err)
	}
	found := map[string]*editorCatActivityString{}
	var id, key, sourceText string
	if _, err := pgx.ForEachRow(rows, []any{&id, &key, &sourceText}, func() error {
		found[id] = &editorCatActivityString{Key: key, SourceText: sourceText}
		return nil
	}); err != nil {
		return fmt.Errorf("read activity strings: %w", err)
	}
	for i := range items {
		items[i].String = found[canonicalEditorCatID(activityLogPayloadUUID(items[i].Payload, "segmentId"))]
	}
	return nil
}

// addActivityTextChanges reads a save's text from the version it names. A job's entries name the
// job instead, and one job writes a string once in each language.
func (api *editorCatAPI) addActivityTextChanges(ctx context.Context, organizationID, projectID string, items []editorCatActivityItem) error {
	var positions []int32
	var revisionIDs, keyIDs, locales, jobIDs []*string
	for i, item := range items {
		if item.EventType != "string_segment_translation_updated" {
			continue
		}
		revisionID := activityLogPayloadUUID(item.Payload, "revisionId")
		keyID := activityLogPayloadUUID(item.Payload, "segmentId")
		jobID := activityLogPayloadString(item.Payload, "jobId")
		if revisionID == "" && (keyID == "" || jobID == "") {
			continue
		}
		locale := activityLogPayloadString(item.Payload, "targetLocale")
		positions = append(positions, int32(i))
		revisionIDs = append(revisionIDs, optionalNonEmpty(revisionID))
		keyIDs = append(keyIDs, optionalNonEmpty(keyID))
		locales = append(locales, optionalNonEmpty(locale))
		jobIDs = append(jobIDs, optionalNonEmpty(jobID))
	}
	if len(positions) == 0 {
		return nil
	}
	rows, err := api.Pool.Query(ctx, `
        select wanted.position, saved.text, previous.text
        from unnest($3::int[], $4::uuid[], $5::uuid[], $6::text[], $7::text[])
            as wanted(position, revision_id, key_id, locale, job_id)
        cross join lateral (
            select r.id, r.translation_id, r.text, r.created_at
            from project_translation_revisions r
            where r.id = wanted.revision_id and r.organization_id = $1 and r.project_id = $2
            union all
            (
                select r.id, r.translation_id, r.text, r.created_at
                from project_translation_revisions r
                where wanted.revision_id is null and r.translation_key_id = wanted.key_id
                    and r.target_locale = wanted.locale and r.source_job_id = wanted.job_id
                    and r.organization_id = $1 and r.project_id = $2
                order by r.created_at desc, r.id desc
                limit 1
            )
        ) saved
        left join lateral (
            select p.text
            from project_translation_revisions p
            where p.translation_id = saved.translation_id
                and (p.created_at, p.id) < (saved.created_at, saved.id)
            order by p.created_at desc, p.id desc
            limit 1
        ) previous on true`,
		organizationID, projectID, positions, revisionIDs, keyIDs, locales, jobIDs)
	if err != nil {
		return fmt.Errorf("load activity texts: %w", err)
	}
	var position int32
	var after string
	var before *string
	if _, err := pgx.ForEachRow(rows, []any{&position, &after, &before}, func() error {
		items[position].TextChange = &editorCatActivityTextChange{Before: before, After: after}
		return nil
	}); err != nil {
		return fmt.Errorf("read activity texts: %w", err)
	}
	return nil
}
