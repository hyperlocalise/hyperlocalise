package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func (api *editorCatAPI) getSegmentTarget(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	sourcePath, err := requireEditorCatQuery(query, "sourcePath", 2048)
	if err != nil {
		return nil, 0, err
	}
	targetLocale, err := requireEditorCatQuery(query, "targetLocale", 32)
	if err != nil {
		return nil, 0, err
	}
	externalStringID := trimEditorCat(r.PathValue("externalStringId"))
	if api.usesEditorCatWholeFileTarget(r, actor, project, sourcePath, externalStringID) {
		target, err := api.wholeFileTarget(r, actor, project, sourcePath, targetLocale)
		if err != nil {
			return nil, 0, err
		}
		return map[string]any{"target": target}, 200, nil
	}
	translation, err := api.loadTextTarget(r, actor, project, sourcePath, targetLocale, externalStringID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"target": translation}, 200, nil
}

func (api *editorCatAPI) usesEditorCatWholeFileTarget(r *http.Request, actor editorCatActor, project editorCatProject, sourcePath, externalStringID string) bool {
	if isEditorCatAllFiles(sourcePath) {
		return false
	}
	if isEditorCatBinaryWholeFile(sourcePath) && !isEditorCatOffice(sourcePath) {
		return true
	}
	if !isEditorCatSegmentedFile(sourcePath) {
		return false
	}
	if looksLikeEditorCatFileBackedAlias(externalStringID, sourcePath) {
		return true
	}
	sourceFileID, err := api.sourceFileID(r, actor, project, sourcePath)
	return err == nil && externalStringID == sourceFileID
}

func (api *editorCatAPI) wholeFileTarget(r *http.Request, actor editorCatActor, project editorCatProject, sourcePath, targetLocale string) (*editorCatTranslation, error) {
	kind := editorCatSourceKind(sourcePath)
	table := "project_image_variants"
	if kind == editorCatKindVideo {
		table = "project_video_variants"
	}
	var id, status string
	var storedFileID *string
	var sourceOutdated bool
	err := api.Pool.QueryRow(r.Context(), `
        select id, status, stored_file_id, source_outdated from `+table+`
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4
        limit 1`, actor.OrganizationID, project.ID, sourcePath, targetLocale).Scan(&id, &status, &storedFileID, &sourceOutdated)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	contentKind := string(kind)
	var asset *string
	if storedFileID != nil && *storedFileID != "" {
		url := editorCatAssetPath(actor.OrganizationSlug, project.ID, *storedFileID)
		asset = &url
	}
	return &editorCatTranslation{
		Text:                  "",
		ExternalTranslationID: &id,
		IsApproved:            status == "approved",
		ContentKind:           &contentKind,
		TargetAssetURL:        asset,
		ImageVariantID:        &id,
		Status:                status,
		SourceOutdated:        sourceOutdated,
	}, nil
}

func (api *editorCatAPI) loadTextTarget(r *http.Request, actor editorCatActor, project editorCatProject, sourcePath, targetLocale, externalStringID string) (*editorCatTranslation, error) {
	keyID, err := api.RequireTranslationKey(r, actor, project, sourcePath, externalStringID)
	if err != nil {
		return nil, err
	}
	var id, text, status, origin string
	var version int64
	var sourceOutdated bool
	err = api.Pool.QueryRow(r.Context(), `
        select id, text, status, version, origin::text, source_outdated from project_translations
        where organization_id=$1 and project_id=$2 and translation_key_id=$3 and target_locale=$4
        limit 1`, actor.OrganizationID, project.ID, keyID, targetLocale).Scan(&id, &text, &status, &version, &origin, &sourceOutdated)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	translation := &editorCatTranslation{
		Text:                  text,
		ExternalTranslationID: &id,
		IsApproved:            status == "approved",
		Status:                status,
		Origin:                origin,
		SourceOutdated:        sourceOutdated,
	}
	translation.SetVersion(version)
	return translation, nil
}

func (api *editorCatAPI) getSegmentComments(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	sourcePath, err := requireEditorCatQuery(query, "sourcePath", 2048)
	if err != nil {
		return nil, 0, err
	}
	targetLocale, err := requireEditorCatQuery(query, "targetLocale", 32)
	if err != nil {
		return nil, 0, err
	}
	target, err := api.RequireCommentTarget(r, actor, project, sourcePath, r.PathValue("externalStringId"))
	if err != nil {
		return nil, 0, err
	}
	comments, err := api.listSegmentComments(r, actor, project, targetLocale, target.SegmentID())
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"comments": comments}, 200, nil
}

// listSegmentComments reads the comments on one string or whole file, oldest first.
func (api *editorCatAPI) listSegmentComments(r *http.Request, actor editorCatActor, project editorCatProject, targetLocale, segmentID string) ([]editorCatComment, error) {
	result := []editorCatComment{}
	rows, err := api.Pool.Query(r.Context(), `
        select c.id, c.type, c.status, c.text, c.created_at, c.target_locale,
               u.first_name, u.last_name, u.email,
               c.author_user_id::text, c.parent_id::text, c.mentioned_user_ids, c.resolved_at,
               ru.first_name, ru.last_name, c.edited_at
        from project_translation_comments c
        left join users u on u.id = c.author_user_id
        left join users ru on ru.id = c.resolved_by_user_id
        where c.organization_id=$1 and c.project_id=$2 and c.target_locale=$3
          and (c.translation_key_id = $4 or c.repository_source_file_id = $4)
          and (
            c.type='comment'
            or (c.type='issue' and not exists (
                select 1 from issue_sheet_issues i where i.linked_comment_id = c.id
            ))
          )
        order by c.created_at`, actor.OrganizationID, project.ID, targetLocale, segmentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var commentType, text, locale string
		var status, first, last, email *string
		var authorUserID, parentID, resolvedFirst, resolvedLast *string
		var mentionedRaw []byte
		var resolvedAt, editedAt *time.Time
		var created time.Time
		var comment editorCatComment
		if err := rows.Scan(&comment.ExternalCommentID, &commentType, &status, &text, &created, &locale, &first, &last, &email,
			&authorUserID, &parentID, &mentionedRaw, &resolvedAt, &resolvedFirst, &resolvedLast, &editedAt); err != nil {
			return nil, err
		}
		comment.AuthorUserID = authorUserID
		comment.ParentCommentID = parentID
		comment.MentionedUserIDs = decodeEditorCatMentionIDs(mentionedRaw)
		if resolvedAt != nil {
			formatted := formatGlossaryTime(*resolvedAt)
			comment.ResolvedAt = &formatted
			comment.ResolvedBy = formatEditorCatAuthor(resolvedFirst, resolvedLast, nil)
		}
		if editedAt != nil {
			formatted := formatGlossaryTime(*editedAt)
			comment.EditedAt = &formatted
		}
		createdAt := formatGlossaryTime(created)
		comment.Type = commentType
		comment.Status = status
		comment.Text = text
		comment.CreatedAt = &createdAt
		comment.Locale = &locale
		actor.SetCommentRights(&comment, locale)
		if actor.TaskScope != nil {
			// Names only: a member's email address is not for someone here through a task.
			email = nil
		}
		comment.Author = formatEditorCatAuthor(first, last, email)
		result = append(result, comment)
	}
	return result, rows.Err()
}

func (api *editorCatAPI) saveTranslation(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatTranslationInput
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	return api.ApplyTranslation(r, actor, project, body)
}

func (api *editorCatAPI) updateTranslationStatus(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatStatusInput
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	return api.ApplyStatus(r, actor, project, body)
}

func (api *editorCatAPI) saveComment(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatCommentInput
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	return api.ApplyComment(r, actor, project, body)
}

func (api *editorCatAPI) resolveComment(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	commentID, err := parseEditorCatUUID(r.PathValue("commentId"))
	if err != nil {
		return nil, 0, editorCatFailure(400, "native_cat_issue_unsupported", "Native CAT issues are tracked in Issues. Resolve them from the Issues section.")
	}
	var existingType, status, commentLocale string
	var authorID *string
	var translationKeyID string
	err = api.Pool.QueryRow(r.Context(), `
        select type, coalesce(status,''), author_user_id, coalesce(translation_key_id::text, ''), target_locale
        from project_translation_comments
        where id=$1 and organization_id=$2 and project_id=$3`, commentID, actor.OrganizationID, project.ID,
	).Scan(&existingType, &status, &authorID, &translationKeyID, &commentLocale)
	if err == nil && existingType == "comment" {
		return api.SetCommentThreadResolved(r, actor, project, commentID, true)
	}
	if errors.Is(err, pgx.ErrNoRows) || existingType != "issue" || status == "resolved" {
		return nil, 0, editorCatFailure(400, "native_cat_issue_unsupported", "Native CAT issues are tracked in Issues. Resolve them from the Issues section.")
	}
	if err != nil {
		return nil, 0, err
	}
	if !actor.CanResolveComment(existingType, authorID, nil, commentLocale) {
		return nil, 0, editorCatFailure(400, "native_cat_issue_unsupported", "Native CAT issues are tracked in Issues. Resolve them from the Issues section.")
	}
	if err := api.RejectProtectedKey(r.Context(), project.ID, translationKeyID); err != nil {
		return nil, 0, err
	}
	var comment editorCatComment
	var created time.Time
	var locale string
	var first, last, email *string
	err = synctag.InTx(r.Context(), api.Pool, synctag.UserOrSystem(actor.UserID), func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `
            update project_translation_comments
            set status='resolved', updated_at=now()
            where id=$1
            returning id, type, status, text, created_at, target_locale`, commentID,
		).Scan(&comment.ExternalCommentID, &comment.Type, &comment.Status, &comment.Text, &created, &locale)
	})
	if err != nil {
		return nil, 0, err
	}
	createdAt := formatGlossaryTime(created)
	comment.CreatedAt = &createdAt
	comment.Locale = &locale
	comment.CanResolve = true
	_ = api.Pool.QueryRow(r.Context(), `
        select u.first_name, u.last_name, u.email
        from project_translation_comments c
        left join users u on u.id = c.author_user_id
        where c.id=$1`, commentID).Scan(&first, &last, &email)
	comment.Author = formatEditorCatAuthor(first, last, email)
	return map[string]any{"comment": comment}, 200, nil
}

func (api *editorCatAPI) setHidden(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanManageSegments() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath        string   `json:"sourcePath"`
		ExternalStringIDs []string `json:"externalStringIds"`
		IsHidden          bool     `json:"isHidden"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	ids := uniqueEditorCatIDs(body.ExternalStringIDs, editorCatMaxHiddenBatch)
	if len(ids) == 0 {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if err := rejectProtectedEditorCatKeys(r.Context(), api.Pool, project.ID, ids); err != nil {
		return nil, 0, err
	}
	// A person's choice, so a repository sync no longer owns the hidden state.
	sql := `update project_translation_keys set is_hidden=$4, hidden_by_sync_at=null, updated_at=now()
        where organization_id=$1 and project_id=$2 and id = any($3::uuid[])`
	args := []any{actor.OrganizationID, project.ID, ids, body.IsHidden}
	if !isEditorCatAllFiles(body.SourcePath) {
		args = append(args, trimEditorCat(body.SourcePath))
		sql += editorCatSourcePathScopeSQL("project_translation_keys", 5)
	}
	var tag pgconn.CommandTag
	err := synctag.InTx(r.Context(), api.Pool, synctag.UserOrSystem(actor.UserID), func(tx pgx.Tx) error {
		var err error
		tag, err = tx.Exec(r.Context(), sql, args...)
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	eventType := "string_segment_unhidden"
	if body.IsHidden {
		eventType = "string_segment_hidden"
	}
	api.RecordSegmentActivity(r, actor, project, editorCatSegmentActivity{
		EventType:  eventType,
		SegmentID:  ids[0],
		SegmentIDs: ids,
		SourcePath: trimEditorCat(body.SourcePath),
		ItemCount:  int(tag.RowsAffected()),
	})
	return map[string]any{"updatedCount": tag.RowsAffected(), "isHidden": body.IsHidden}, 200, nil
}

// deleteEditorCatSegmentLocks removes existing locks and returns the requested ids that were deleted, in request order.
func deleteEditorCatSegmentLocks(ctx context.Context, tx pgx.Tx, organizationID, projectID, targetLocale string, ids []string) ([]string, error) {
	rows, err := tx.Query(ctx, `
        delete from project_cat_segment_locks
        where organization_id=$1 and project_id=$2 and target_locale=$3 and external_string_id = any($4::text[])
        returning external_string_id`,
		organizationID, projectID, targetLocale, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	deleted := make(map[string]struct{}, len(ids))
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		deleted[id] = struct{}{}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	unlocked := make([]string, 0, len(deleted))
	for _, id := range ids {
		if _, ok := deleted[id]; ok {
			unlocked = append(unlocked, id)
		}
	}
	return unlocked, nil
}

func (api *editorCatAPI) setLocked(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanManageSegments() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	var body struct {
		SourcePath        string   `json:"sourcePath"`
		TargetLocale      string   `json:"targetLocale"`
		ExternalStringIDs []string `json:"externalStringIds"`
		IsLocked          bool     `json:"isLocked"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	targetLocale := trimEditorCat(body.TargetLocale)
	ids := uniqueEditorCatIDs(body.ExternalStringIDs, editorCatMaxHiddenBatch)
	if targetLocale == "" || len(ids) == 0 {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if err = synctag.Tag(r.Context(), tx, synctag.UserOrSystem(actor.UserID)); err != nil {
		return nil, 0, err
	}
	if project.Source == "native" {
		if err := lockEditorCatKeys(r.Context(), tx, actor, project, ids); err != nil {
			return nil, 0, err
		}
	}
	if !body.IsLocked {
		unlocked, err := deleteEditorCatSegmentLocks(r.Context(), tx, actor.OrganizationID, project.ID, targetLocale, ids)
		if err != nil {
			return nil, 0, err
		}
		if err = tx.Commit(r.Context()); err != nil {
			return nil, 0, err
		}
		if len(unlocked) > 0 {
			api.RecordSegmentActivity(r, actor, project, editorCatSegmentActivity{
				EventType:    "string_segment_unlocked",
				SegmentID:    unlocked[0],
				SegmentIDs:   unlocked,
				SourcePath:   trimEditorCat(body.SourcePath),
				TargetLocale: targetLocale,
				ItemCount:    len(unlocked),
			})
		}
		return map[string]any{"contentEditorSegmentLock": map[string]any{"updatedCount": len(unlocked), "isLocked": false}}, 200, nil
	}
	_, err = tx.Exec(r.Context(), `
        insert into project_cat_segment_locks (
            organization_id, project_id, target_locale, external_string_id, locked_by_user_id
        )
        select $1, $2, $3, id, $5
        from unnest($4::text[]) as id
        on conflict (organization_id, project_id, target_locale, external_string_id)
        do update set locked_by_user_id=excluded.locked_by_user_id, updated_at=now()`,
		actor.OrganizationID, project.ID, targetLocale, ids, actor.UserID)
	if err != nil {
		return nil, 0, err
	}
	if err = tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	api.RecordSegmentActivity(r, actor, project, editorCatSegmentActivity{
		EventType:    "string_segment_locked",
		SegmentID:    ids[0],
		SegmentIDs:   ids,
		SourcePath:   trimEditorCat(body.SourcePath),
		TargetLocale: targetLocale,
		ItemCount:    len(ids),
	})
	return map[string]any{"contentEditorSegmentLock": map[string]any{"updatedCount": len(ids), "isLocked": true}}, 200, nil
}

func (api *editorCatAPI) setMaxLength(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanManageSegments() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath       string `json:"sourcePath"`
		ExternalStringID string `json:"externalStringId"`
		MaxLength        *int   `json:"maxLength"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if r.PathValue("externalStringId") != trimEditorCat(body.ExternalStringID) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if body.MaxLength != nil && (*body.MaxLength < 1 || *body.MaxLength > editorCatMaxCharacterLimit) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, trimEditorCat(body.SourcePath), body.ExternalStringID)
	if err != nil {
		return nil, 0, editorCatFailure(404, "translation_key_not_found", "Translation key not found")
	}
	if err := api.RejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	var saved *int
	err = synctag.InTx(r.Context(), api.Pool, synctag.UserOrSystem(actor.UserID), func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `
            update project_translation_keys set max_length=$2, updated_at=now()
            where id=$1 returning max_length`, keyID, body.MaxLength).Scan(&saved)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(404, "translation_key_not_found", "Translation key not found")
	}
	if err != nil {
		return nil, 0, err
	}
	segment := map[string]any{"externalStringId": keyID}
	if saved != nil && *saved > 0 {
		segment["maxLength"] = *saved
	}
	return map[string]any{"segment": segment}, 200, nil
}

func (api *editorCatAPI) treatAsImage(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	return api.setContentKind(r, actor, project, "treatAsImage", "image_url")
}

func (api *editorCatAPI) treatAsVideo(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	return api.setContentKind(r, actor, project, "treatAsVideo", "video_url")
}

func (api *editorCatAPI) setContentKind(r *http.Request, actor editorCatActor, project editorCatProject, flagField, kind string) (any, int, error) {
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	raw, err := ioReadAllLimited(r)
	if err != nil {
		return nil, 0, err
	}
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	externalStringID, _ := payload["externalStringId"].(string)
	sourcePath, _ := payload["sourcePath"].(string)
	flag, _ := payload[flagField].(bool)
	if r.PathValue("externalStringId") != trimEditorCat(externalStringID) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, trimEditorCat(sourcePath), externalStringID)
	if err != nil {
		return nil, 0, editorCatFailure(400, "key_not_found", "Translation key not found")
	}
	if err := api.RejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	var metadata []byte
	var key, sourceText string
	err = api.Pool.QueryRow(r.Context(), `
        select key, source_text, metadata from project_translation_keys where id=$1`, keyID,
	).Scan(&key, &sourceText, &metadata)
	if err != nil {
		return nil, 0, err
	}
	meta := map[string]any{}
	if len(metadata) > 0 {
		_ = json.Unmarshal(metadata, &meta)
	}
	if flag {
		meta["contentKind"] = kind
	} else if meta["contentKind"] == kind {
		delete(meta, "contentKind")
	}
	encoded, err := json.Marshal(meta)
	if err != nil {
		return nil, 0, err
	}
	err = synctag.InTx(r.Context(), api.Pool, synctag.UserOrSystem(actor.UserID), func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `update project_translation_keys set metadata=$2::jsonb, updated_at=now() where id=$1`, keyID, encoded)
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	contentKind := "text"
	if flag {
		contentKind = kind
	}
	segment := map[string]any{
		"externalStringId": keyID,
		"key":              key,
		"sourceText":       sourceText,
		"contentKind":      contentKind,
	}
	if kind == "image_url" {
		segment["looksLikeImageUrl"] = flag || looksLikeEditorCatImageURL(sourceText)
		if flag {
			segment["sourceAssetUrl"] = sourceText
		}
	}
	if kind == "video_url" {
		segment["looksLikeVideoUrl"] = flag || looksLikeEditorCatVideoURL(sourceText)
		if flag {
			segment["sourceAssetUrl"] = sourceText
		}
	}
	return map[string]any{"segment": segment}, 200, nil
}

func (api *editorCatAPI) updateImageStatus(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath   string `json:"sourcePath"`
		TargetLocale string `json:"targetLocale"`
		Status       string `json:"status"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	switch body.Status {
	case "draft", "needs_review", "approved", "rejected":
	default:
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	sourcePath := trimEditorCat(body.SourcePath)
	targetLocale := trimEditorCat(body.TargetLocale)
	if !actor.CanEditLocale(targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if (body.Status == "approved" || body.Status == "rejected") && !actor.CanApproveLocale(targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := api.rejectProtectedBranchQuery(r, project.ID); err != nil {
		return nil, 0, err
	}
	sourceFile, _ := api.sourceFileID(r, actor, project, sourcePath)
	ids := []string{binaryEditorCatStringID(sourceFile, sourcePath), "binary:" + sourcePath, "image:" + sourcePath, "video:" + sourcePath}
	if err := api.RejectIfLocked(r, actor, project, targetLocale, ids); err != nil {
		return nil, 0, err
	}
	table := "project_image_variants"
	if editorCatSourceKind(sourcePath) == editorCatKindVideo {
		table = "project_video_variants"
	}
	var boundFileID *string
	boundErr := api.Pool.QueryRow(r.Context(), `
        select repository_source_file_id::text from `+table+`
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4`,
		actor.OrganizationID, project.ID, sourcePath, targetLocale,
	).Scan(&boundFileID)
	if boundErr != nil && !errors.Is(boundErr, pgx.ErrNoRows) {
		return nil, 0, boundErr
	}
	if boundFileID != nil && editorCatVariantBoundToOtherSourceFile(*boundFileID, sourceFile) {
		return nil, 0, editorCatVariantBranchConflict()
	}
	var reviewedAt *time.Time
	var reviewedBy *string
	if body.Status == "approved" || body.Status == "rejected" {
		now := time.Now().UTC()
		reviewedAt = &now
		reviewedBy = &actor.UserID
	}
	var id, status string
	var storedFileID *string
	err := api.Pool.QueryRow(r.Context(), `
        update `+table+`
        set status=$5, reviewed_at=$6, reviewed_by_user_id=$7, updated_at=now()
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4
          and (
            $8 = ''
            or repository_source_file_id is null
            or repository_source_file_id = nullif($8, '')::uuid
          )
          and ($9::boolean or status <> 'approved')
        returning id, status, stored_file_id`,
		actor.OrganizationID, project.ID, sourcePath, targetLocale, body.Status, reviewedAt, reviewedBy, strings.TrimSpace(sourceFile), actor.CanApproveLocale(targetLocale),
	).Scan(&id, &status, &storedFileID)
	if errors.Is(err, pgx.ErrNoRows) {
		variantState := api.editorCatImageVariantState
		if table == "project_video_variants" {
			variantState = api.editorCatVideoVariantState
		}
		currentStatus, _, _, stateErr := variantState(r, actor, project, sourcePath, targetLocale)
		if stateErr != nil {
			return nil, 0, stateErr
		}
		if err := rejectApprovedEditorCatFile(actor, targetLocale, currentStatus, true); err != nil {
			return nil, 0, err
		}
		return nil, 0, editorCatFailure(400, "variant_not_found", "File variant not found")
	}
	if err != nil {
		return nil, 0, err
	}
	var asset *string
	if storedFileID != nil && *storedFileID != "" {
		url := editorCatAssetPath(actor.OrganizationSlug, project.ID, *storedFileID)
		asset = &url
	}
	tmEntriesWritten := 0
	if status == "approved" && table == "project_image_variants" {
		tmEntriesWritten = api.editorCatImageApprovalTMWritten(r.Context(), actor, project, sourceFile, sourcePath, targetLocale, id)
	}
	return map[string]any{
		"imageVariant": map[string]any{
			"id":             id,
			"status":         status,
			"targetAssetUrl": asset,
			"storedFileId":   storedFileID,
		},
		"tmEntriesWritten": tmEntriesWritten,
	}, 200, nil
}

func (api *editorCatAPI) rejectProtectedBranchQuery(r *http.Request, projectID string) error {
	name := nativeproject.ResolveBranchName(r.URL.Query().Get("branch"))
	var protected bool
	err := api.Pool.QueryRow(r.Context(), `
		select coalesce((
			select is_protected from project_branches
			where project_id = $1 and name = $2 and status = 'active'
		), false)`, projectID, name).Scan(&protected)
	if err != nil || !protected {
		return err
	}
	return editorCatFailure(http.StatusConflict, "protected_branch", "This branch is protected.")
}

func ioReadAllLimited(r *http.Request) ([]byte, error) {
	decoder := json.NewDecoder(r.Body)
	var payload json.RawMessage
	if err := decoder.Decode(&payload); err != nil {
		if isRequestBodyTooLarge(err) {
			return nil, editorCatFailure(413, "payload_too_large", "request body exceeds maximum allowed size")
		}
		return nil, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	return payload, nil
}
