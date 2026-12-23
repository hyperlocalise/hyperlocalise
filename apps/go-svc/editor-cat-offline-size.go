package main

import (
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
)

// What a synced row takes besides its text: ids, times, the version and field tags. Measured on
// the replica of HL-1138, where a short string with its translation takes about 0.37 KB.
const (
	offlineKeyOverheadBytes         = 200
	offlineTranslationOverheadBytes = 150
	offlineCommentOverheadBytes     = 250
)

type editorCatOfflineFile struct {
	// FileID and Branch name the file in a Harmonia scope.
	FileID     string `json:"fileId"`
	SourcePath string `json:"sourcePath"`
	Branch     string `json:"branch"`
	// StringCount leaves out the strings the editor's list leaves out.
	StringCount int64 `json:"stringCount"`
	// EstimatedBytes is about what the file takes on the person's computer in this language.
	EstimatedBytes int64 `json:"estimatedBytes"`
}

// getOfflineSize handles GET .../files/detail/cat/offline-size. Iris shows it before it downloads
// a file, or with sourcePath=* a whole branch, for work without a connection.
func (api *editorCatAPI) getOfflineSize(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	sourcePath := trimEditorCat(query.Get("sourcePath"))
	locale := trimEditorCat(query.Get("targetLocale"))
	if sourcePath == "" || locale == "" {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "sourcePath and targetLocale are required")
	}
	var fileID *string
	if !isEditorCatAllFiles(sourcePath) {
		id, err := api.sourceFileID(r, actor, project, sourcePath)
		if err != nil {
			return nil, 0, err
		}
		fileID = &id
	}
	rows, err := api.Pool.Query(r.Context(), editorCatOfflineSizeSQL,
		actor.OrganizationID, project.ID, nativeproject.ResolveBranchName(query.Get("branch")), locale, fileID,
		offlineKeyOverheadBytes, offlineTranslationOverheadBytes, offlineCommentOverheadBytes)
	if err != nil {
		return nil, 0, err
	}
	files, err := pgx.CollectRows(rows, pgx.RowToStructByPos[editorCatOfflineFile])
	if err != nil {
		return nil, 0, err
	}
	noteRequest(r, "queue_kind", editorCatQueueKind(sourcePath), "target_locale", locale, "files", len(files))
	return map[string]any{"files": files}, 200, nil
}

// The sizes cover every row a Harmonia snapshot of the file sends, unlisted strings too.
// A file without strings is there with zeros: Iris takes the file's ID from here.
var editorCatOfflineSizeSQL = `
    with keys as (
        select k.id, k.repository_source_file_id as file_id,
            ` + editorCatExcludeCalloutFenceSQL("k") + ` and k.hidden_by_sync_at is null
                and ` + pluralFormAppliesSQL("k", "$4::text") + ` as listed,
            $6::bigint + octet_length(k.key) + octet_length(k.source_text) + coalesce(octet_length(k.context), 0)
                + coalesce(octet_length(k.inline_tags::text), 0) as bytes
        from project_translation_keys k
        where k.organization_id = $1 and k.project_id = $2 and k.branch_name = $3
            and k.repository_source_file_id is not null
            and ($5::uuid is null or k.repository_source_file_id = $5::uuid)
    ), sizes as (
        select file_id, count(*) filter (where listed) as strings, sum(bytes) as bytes
        from keys group by file_id
        union all
        select k.file_id, 0, sum($7::bigint + octet_length(t.text))
        from keys k join project_translations t on t.translation_key_id = k.id and t.target_locale = $4
        group by k.file_id
        union all
        select k.file_id, 0, sum($8::bigint + octet_length(c.text))
        from keys k join project_translation_comments c on c.translation_key_id = k.id and c.target_locale = $4
        group by k.file_id
    )
    select f.id::text, f.source_path, f.branch_name, coalesce(sum(s.strings), 0)::bigint, coalesce(sum(s.bytes), 0)::bigint
    from repository_source_files f left join sizes s on s.file_id = f.id
    where f.organization_id = $1 and f.project_id = $2 and f.branch_name = $3
        and ($5::uuid is null or f.id = $5::uuid)
    group by f.id, f.source_path, f.branch_name
    order by f.source_path, f.id`
