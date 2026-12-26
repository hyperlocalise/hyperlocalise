package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
)

// Identical source strings form a group. Grouped queues show one representative per group,
// and a grouped save writes every unlocked occurrence in the same queue scope. Original key
// identities and per-key translations stay intact.

type editorCatGroupOccurrence struct {
	ID         string `json:"id"`
	Key        string `json:"key"`
	SourcePath string `json:"sourcePath"`
	IsLocked   bool   `json:"isLocked"`
	MaxLength  *int   `json:"maxLength,omitempty"`
	// The key's context note. Copies of one source string can carry different notes.
	Context *string `json:"context,omitempty"`
}

// editorCatGroupVariant is one distinct translation shared by some occurrences of a group.
type editorCatGroupVariant struct {
	Text        string                     `json:"text"`
	IsApproved  bool                       `json:"isApproved"`
	Occurrences []editorCatGroupOccurrence `json:"occurrences"`
}

func (api *editorCatAPI) getSegmentGroupVariants(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	targetLocale, err := requireEditorCatQuery(query, "targetLocale", 32)
	if err != nil {
		return nil, 0, err
	}
	scopePath, err := requireEditorCatQuery(query, "groupSourcePath", 2048)
	if err != nil {
		return nil, 0, err
	}
	sourcePath, err := requireEditorCatQuery(query, "sourcePath", 2048)
	if err != nil {
		return nil, 0, err
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, sourcePath, r.PathValue("externalStringId"))
	if err != nil {
		return nil, 0, err
	}
	scope := editorCatSaveGroupScope{SourcePath: scopePath, SourcePaths: parseEditorCatSourcePaths(query.Get("groupSourcePaths"))}
	ids, err := api.GroupOccurrenceIDs(r, actor, project, keyID, scope, api.Pool)
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.Pool.Query(r.Context(), `
        select k.id::text, k.key, f.source_path, k.max_length, nullif(trim(k.context), ''), coalesce(t.text, ''), coalesce(t.status::text, 'draft'),
            exists(select 1 from project_cat_segment_locks l where l.organization_id=$1 and l.project_id=$2
                and l.target_locale=$3 and l.external_string_id=k.id::text)
        from project_translation_keys k
        join repository_source_files f on f.id=k.repository_source_file_id
        left join project_translations t on t.translation_key_id=k.id and t.target_locale=$3
            and t.organization_id=$1 and t.project_id=$2
        where k.organization_id=$1 and k.project_id=$2 and k.id=any($4::uuid[])
        order by f.source_path, k.position, k.key, k.id`, actor.OrganizationID, project.ID, targetLocale, ids)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	variants := []*editorCatGroupVariant{}
	byText := map[string]*editorCatGroupVariant{}
	for rows.Next() {
		var occurrence editorCatGroupOccurrence
		var text, status string
		if err := rows.Scan(&occurrence.ID, &occurrence.Key, &occurrence.SourcePath, &occurrence.MaxLength, &occurrence.Context, &text, &status, &occurrence.IsLocked); err != nil {
			return nil, 0, err
		}
		variant := byText[text]
		if variant == nil {
			variant = &editorCatGroupVariant{Text: text, IsApproved: true}
			byText[text] = variant
			variants = append(variants, variant)
		}
		variant.IsApproved = variant.IsApproved && status == "approved"
		variant.Occurrences = append(variant.Occurrences, occurrence)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"variants": variants}, http.StatusOK, nil
}

func parseEditorCatSourcePaths(raw string) []string {
	paths := []string{}
	seen := map[string]bool{}
	for _, part := range strings.Split(raw, ",") {
		path := trimEditorCat(part)
		if path == "" || seen[path] {
			continue
		}
		seen[path] = true
		paths = append(paths, path)
	}
	return paths
}

func insertEditorCatActivity(ctx context.Context, db dictionaryDB, actor editorCatActor, eventType, segmentID string, payload map[string]any) {
	encoded, err := json.Marshal(payload)
	if err != nil {
		slog.ErrorContext(ctx, "editor_cat_activity_encode_failed", "event_type", eventType)
		return
	}
	if _, err = db.Exec(ctx, `insert into organization_activity_events(organization_id,actor_kind,actor_user_id,event_type,target_kind,target_id,payload) values($1,'user',$2,$3,'string_segment',$4,$5::jsonb)`, actor.OrganizationID, actor.UserID, eventType, segmentID, encoded); err != nil {
		slog.ErrorContext(ctx, "editor_cat_activity_insert_failed", "event_type", eventType)
	}
}
