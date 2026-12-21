package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/hyperlocalise/hyperlocalise/internal/translationorigin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type editorCatTranslation struct {
	// Version is the translation row's sync version, the base version for the next write.
	Version *int64 `json:"version,omitempty"`
	// Revision is Version as a string, kept until clients read Version.
	Revision              *string `json:"revision,omitempty"`
	Text                  string  `json:"text"`
	ExternalTranslationID *string `json:"externalTranslationId"`
	IsApproved            bool    `json:"isApproved"`
	ContentKind           *string `json:"contentKind,omitempty"`
	TargetAssetURL        *string `json:"targetAssetUrl,omitempty"`
	ImageVariantID        *string `json:"imageVariantId,omitempty"`
	Status                string  `json:"status,omitempty"`
	// Origin says whether a machine or a person wrote Text (translationorigin values).
	Origin string `json:"origin,omitempty"`
	// SourceOutdated: the source text changed after Text was written or approved.
	SourceOutdated bool `json:"sourceOutdated,omitempty"`
	// QaChecks and QaSkippedModes are populated when POST /targets is called with includeQa: true.
	QaChecks       []segmentvalidate.Check `json:"qaChecks,omitempty"`
	QaSkippedModes []string                `json:"qaSkippedModes,omitempty"`
}

// setVersion sets the translation's sync version and the legacy revision string that mirrors it.
func (t *editorCatTranslation) setVersion(version int64) {
	revision := strconv.FormatInt(version, 10)
	t.Version = &version
	t.Revision = &revision
}

// addEditorCatVersionFields records the translation's version before and after a write on an
// activity payload. before is nil when the write created the translation. beforeRevision and
// afterRevision repeat the versions as strings until readers move to the version fields.
func addEditorCatVersionFields(payload map[string]any, before *editorCatTranslationSnapshot, afterVersion int64) {
	payload["afterVersion"] = afterVersion
	payload["afterRevision"] = strconv.FormatInt(afterVersion, 10)
	if before == nil {
		payload["beforeRevision"] = "missing"
		return
	}
	payload["beforeVersion"] = before.version
	payload["beforeRevision"] = strconv.FormatInt(before.version, 10)
}

type editorCatComment struct {
	ExternalCommentID string  `json:"externalCommentId"`
	Type              string  `json:"type"`
	Status            *string `json:"status"`
	Text              string  `json:"text"`
	CreatedAt         *string `json:"createdAt"`
	Locale            *string `json:"locale"`
	Author            *string `json:"author,omitempty"`
	AuthorUserID      *string `json:"authorUserId,omitempty"`
	// Replies name the root comment of their thread; root comments leave it null.
	ParentCommentID  *string  `json:"parentCommentId"`
	MentionedUserIDs []string `json:"mentionedUserIds"`
	// Set on a resolved root comment.
	ResolvedAt *string `json:"resolvedAt"`
	ResolvedBy *string `json:"resolvedBy,omitempty"`
	// Whether the person asking may resolve or reopen it.
	CanResolve bool `json:"canResolve"`
}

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
	err := api.pool.QueryRow(r.Context(), `
        select id, status, stored_file_id from `+table+`
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4
        limit 1`, actor.organizationID, project.ID, sourcePath, targetLocale).Scan(&id, &status, &storedFileID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	contentKind := string(kind)
	var asset *string
	if storedFileID != nil && *storedFileID != "" {
		url := editorCatAssetPath(actor.organizationSlug, project.ID, *storedFileID)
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
	}, nil
}

func (api *editorCatAPI) loadTextTarget(r *http.Request, actor editorCatActor, project editorCatProject, sourcePath, targetLocale, externalStringID string) (*editorCatTranslation, error) {
	keyID, err := api.requireTranslationKey(r, actor, project, sourcePath, externalStringID)
	if err != nil {
		return nil, err
	}
	var id, text, status, origin string
	var version int64
	var sourceOutdated bool
	err = api.pool.QueryRow(r.Context(), `
        select id, text, status, version, origin::text, source_outdated from project_translations
        where organization_id=$1 and project_id=$2 and translation_key_id=$3 and target_locale=$4
        limit 1`, actor.organizationID, project.ID, keyID, targetLocale).Scan(&id, &text, &status, &version, &origin, &sourceOutdated)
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
	translation.setVersion(version)
	return translation, nil
}

func (api *editorCatAPI) requireTranslationKey(r *http.Request, actor editorCatActor, project editorCatProject, sourcePath, externalStringID string) (string, error) {
	keyID, err := parseEditorCatUUID(externalStringID)
	if err != nil {
		return "", editorCatFailure(404, "cat_segment_not_found", "CAT segment not found")
	}
	sql := `select k.id from project_translation_keys k
        where k.id=$1 and k.organization_id=$2 and k.project_id=$3`
	args := []any{keyID, actor.organizationID, project.ID}
	if !isEditorCatAllFiles(sourcePath) {
		// Match the key's own file path. Resolving a single file id from ?branch=
		// (default main) 404s version-branch keys when the client omits the query.
		sql = `select k.id from project_translation_keys k
            join repository_source_files f on f.id = k.repository_source_file_id
                and f.organization_id = k.organization_id and f.project_id = k.project_id
            where k.id=$1 and k.organization_id=$2 and k.project_id=$3 and f.source_path=$4`
		args = append(args, trimEditorCat(sourcePath))
		if actor.taskScope != nil {
			// A person here through a task is held to the task's branch of the file, which the
			// path alone does not name.
			sql += ` and f.branch_name=$5`
			args = append(args, actor.branch)
		}
	}
	var found string
	err = api.pool.QueryRow(r.Context(), sql, args...).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", editorCatFailure(404, "cat_segment_not_found", "CAT segment not found")
	}
	return found, err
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
	keyID, err := api.requireTranslationKey(r, actor, project, sourcePath, r.PathValue("externalStringId"))
	if err != nil {
		return nil, 0, err
	}
	comments, err := api.listCommentsForKeys(r, actor, project, targetLocale, []string{keyID})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"comments": comments[keyID]}, 200, nil
}

func (api *editorCatAPI) listCommentsForKeys(r *http.Request, actor editorCatActor, project editorCatProject, targetLocale string, keyIDs []string) (map[string][]editorCatComment, error) {
	result := map[string][]editorCatComment{}
	for _, id := range keyIDs {
		result[id] = []editorCatComment{}
	}
	if len(keyIDs) == 0 {
		return result, nil
	}
	rows, err := api.pool.Query(r.Context(), `
        select c.id, c.translation_key_id, c.type, c.status, c.text, c.created_at, c.target_locale,
               u.first_name, u.last_name, u.email,
               c.author_user_id::text, c.parent_id::text, c.mentioned_user_ids, c.resolved_at,
               ru.first_name, ru.last_name
        from project_translation_comments c
        left join users u on u.id = c.author_user_id
        left join users ru on ru.id = c.resolved_by_user_id
        where c.organization_id=$1 and c.project_id=$2 and c.target_locale=$3
          and c.translation_key_id = any($4::uuid[])
          and (
            c.type='comment'
            or (c.type='issue' and not exists (
                select 1 from issue_sheet_issues i where i.linked_comment_id = c.id
            ))
          )
        order by c.created_at`, actor.organizationID, project.ID, targetLocale, keyIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var keyID, commentType, text, locale string
		var status, first, last, email *string
		var authorUserID, parentID, resolvedFirst, resolvedLast *string
		var mentionedRaw []byte
		var resolvedAt *time.Time
		var created time.Time
		var comment editorCatComment
		if err := rows.Scan(&comment.ExternalCommentID, &keyID, &commentType, &status, &text, &created, &locale, &first, &last, &email,
			&authorUserID, &parentID, &mentionedRaw, &resolvedAt, &resolvedFirst, &resolvedLast); err != nil {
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
		createdAt := formatGlossaryTime(created)
		comment.Type = commentType
		comment.Status = status
		comment.Text = text
		comment.CreatedAt = &createdAt
		comment.Locale = &locale
		comment.CanResolve = actor.canResolveComment(commentType, authorUserID, parentID, locale)
		if actor.taskScope != nil {
			// Names only: a member's email address is not for someone here through a task.
			email = nil
		}
		comment.Author = formatEditorCatAuthor(first, last, email)
		result[keyID] = append(result[keyID], comment)
	}
	return result, rows.Err()
}

func formatEditorCatAuthor(first, last, email *string) *string {
	parts := make([]string, 0, 2)
	if first != nil && trimEditorCat(*first) != "" {
		parts = append(parts, trimEditorCat(*first))
	}
	if last != nil && trimEditorCat(*last) != "" {
		parts = append(parts, trimEditorCat(*last))
	}
	name := strings.TrimSpace(strings.Join(parts, " "))
	if name == "" && email != nil {
		name = trimEditorCat(*email)
	}
	if name == "" {
		return nil
	}
	return &name
}

type editorCatTranslationInput struct {
	SourcePath       string `json:"sourcePath"`
	TargetLocale     string `json:"targetLocale"`
	ExternalStringID string `json:"externalStringId"`
	Text             string `json:"text"`
	Approve          *bool  `json:"approve"`
	// Group writes the translation to every identical source string in this queue scope.
	Group *editorCatSaveGroupScope `json:"group"`
	// QA is the editor's save-gate outcome: saved anyway, and failing checks it ran that
	// go-svc cannot re-run. Optional; older clients omit it.
	QA *editorCatQaReport `json:"qa"`
	// BaseVersion is the version of the translation the client showed when the person edited or
	// approved it, or 0 when it showed none. Optional; older clients omit it. When it is set and
	// someone else has changed the text since, the save is refused with stale_base. A group save
	// checks it against the row the person saved from only.
	BaseVersion *int64 `json:"baseVersion,omitempty"`
}

// errEditorCatEmptyApproval refuses to approve a translation with no text: an approved empty
// string would ship as a blank in the approved download.
func errEditorCatEmptyApproval() error {
	return editorCatFailure(422, "cat_translation_empty", "Empty translations can't be approved")
}

// editorCatRejectMissingPluralForms refuses to approve an ICU plural that has no form for a
// category the target language selects, such as Polish `few` left empty in the editor's form
// fields (which leaves the form out of the saved ICU), or that has a blank case such as
// `other {}`. Drafts may still lack forms; only approval needs every form, so every
// client, Iris included, gets the same answer. Each form
// of a plural stored as a key per form (Android `<plurals>`) is its own translation, and an
// empty one is already refused as cat_translation_empty.
func editorCatRejectMissingPluralForms(input editorCatValidationInput) error {
	if segmentvalidate.ParseMessageFormat(input.messageFormat) == segmentvalidate.MessageFormatI18next {
		return nil
	}
	if forms := segmentvalidate.MissingPluralCases(input.targetLocale, input.targetText); len(forms) > 0 {
		return editorCatFailure(422, "cat_plural_form_missing", segmentvalidate.MissingPluralMessage(input.targetLocale, forms))
	}
	// A case that is there but blank, such as `other {}` left empty in the form fields,
	// shows nothing for its numbers.
	if forms := segmentvalidate.EmptyPluralCases(input.targetLocale, input.targetText); len(forms) > 0 {
		return editorCatFailure(422, "cat_plural_form_missing", segmentvalidate.EmptyPluralMessage(input.targetLocale, forms))
	}
	return nil
}

func (api *editorCatAPI) saveTranslation(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.canEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatTranslationInput
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	return api.applyTranslation(r, actor, project, body)
}

func (api *editorCatAPI) applyTranslation(r *http.Request, actor editorCatActor, project editorCatProject, body editorCatTranslationInput) (any, int, error) {
	sourcePath := trimEditorCat(body.SourcePath)
	targetLocale := trimEditorCat(body.TargetLocale)
	if sourcePath == "" || targetLocale == "" || len(body.Text) > 100_000 || (body.BaseVersion != nil && *body.BaseVersion < 0) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if !actor.canEditLocale(targetLocale) || (body.Approve != nil && *body.Approve && !actor.canApproveLocale(targetLocale)) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if body.Approve != nil && *body.Approve && strings.TrimSpace(body.Text) == "" {
		return nil, 0, errEditorCatEmptyApproval()
	}
	if body.Group != nil && (trimEditorCat(body.Group.SourcePath) == "" || len(body.Group.SourcePaths) > editorCatMaxGroupSaveOccurrences || len(body.Group.OccurrenceIDs) > editorCatMaxGroupSaveOccurrences) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if body.Group == nil {
		if err := api.rejectIfLocked(r, actor, project, targetLocale, []string{trimEditorCat(body.ExternalStringID)}); err != nil {
			return nil, 0, err
		}
	}
	keyID, err := api.requireTranslationKey(r, actor, project, sourcePath, body.ExternalStringID)
	if err != nil {
		if catErr, ok := err.(*editorCatError); ok && catErr.code == "cat_segment_not_found" {
			return nil, 0, editorCatFailure(400, "translation_key_not_found", "Translation key not found")
		}
		return nil, 0, err
	}
	if err := api.rejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	tx, err := api.pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	keyIDs := []string{keyID}
	if body.Group != nil {
		keyIDs, err = api.editorCatGroupOccurrenceIDs(r, actor, project, keyID, *body.Group, tx)
		if err != nil {
			return nil, 0, err
		}
		keyIDs = uniqueEditorCatIDs(keyIDs, editorCatMaxGroupSaveOccurrences)
	}
	if err = lockEditorCatKeys(r.Context(), tx, actor, project, keyIDs); err != nil {
		return nil, 0, err
	}
	if body.Group != nil {
		current, err := api.editorCatGroupOccurrenceIDs(r, actor, project, keyID, *body.Group, tx)
		if err != nil {
			return nil, 0, err
		}
		keyIDs = uniqueEditorCatIDs(intersectEditorCatIDs(keyIDs, current), editorCatMaxGroupSaveOccurrences)
		if len(keyIDs) == 0 {
			keyIDs = []string{keyID}
		}
	}
	if err := api.rejectProtectedKeys(r.Context(), project.ID, keyIDs); err != nil {
		return nil, 0, err
	}
	// A translator changes only the strings their open tasks give them, in those languages.
	keyIDs, err = holdTranslatorSaveToTasks(r.Context(), tx, actor, project.ID, targetLocale, keyID, keyIDs)
	if err != nil {
		return nil, 0, err
	}
	lockedIDs, err := editorCatLockedKeyIDs(r, tx, actor, project, targetLocale, keyIDs)
	if err != nil {
		return nil, 0, err
	}
	if body.Group == nil && lockedIDs[canonicalEditorCatID(keyID)] {
		return nil, 0, editorCatFailure(409, "cat_segment_locked", "Segment is locked")
	}
	status := "draft"
	var reviewedAt *time.Time
	var reviewedBy *string
	if body.Approve != nil && *body.Approve {
		status = "approved"
		now := time.Now().UTC()
		reviewedAt = &now
		reviewedBy = &actor.userID
	}
	groupID, err := queryEditorCatGroupID(r.Context(), tx, actor.organizationID, project.ID, keyID)
	if err != nil {
		return nil, 0, err
	}
	operationID := ""
	if len(keyIDs) > 1 {
		operationID = uuid.NewString()
	}
	tags := actor.syncTags()
	if operationID != "" {
		tags = tags.WithOperation(operationID)
	}
	if err = synctag.Tag(r.Context(), tx, tags); err != nil {
		return nil, 0, err
	}
	qaPolicy, err := loadEditorCatQaPolicy(r.Context(), tx, actor.organizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}
	qaTrigger := "editor_save"
	if body.Approve != nil && *body.Approve {
		qaTrigger = "editor_approve"
	}
	var saved editorCatTranslation
	skippedApproved := false
	savedIDs := make([]string, 0, len(keyIDs))
	activities := make([]editorCatActivityRow, 0, len(keyIDs))
	savedPaths := make([]string, 0, len(keyIDs))
	approvedTranslationIDs := []string{}
	for _, occurrenceID := range keyIDs {
		if lockedIDs[canonicalEditorCatID(occurrenceID)] {
			continue
		}
		var occurrenceSourceText, occurrencePath, occurrenceMessageFormat string
		var occurrenceMaxLength *int
		var occurrencePlaceholderPatterns []string
		err = tx.QueryRow(r.Context(), `
            select k.source_text, coalesce(f.source_path, $4), k.max_length, coalesce(f.message_format, 'auto'), `+segmentvalidate.EffectivePlaceholderPatternsSQL("f.placeholder_patterns", "k.project_id")+`
            from project_translation_keys k
            left join repository_source_files f on f.id=k.repository_source_file_id
                and f.organization_id=k.organization_id and f.project_id=k.project_id
            where k.organization_id=$1 and k.project_id=$2 and k.id=$3`,
			actor.organizationID, project.ID, occurrenceID, sourcePath,
		).Scan(&occurrenceSourceText, &occurrencePath, &occurrenceMaxLength, &occurrenceMessageFormat, &occurrencePlaceholderPatterns)
		if err != nil {
			return nil, 0, err
		}
		validation := editorCatValidationInput{
			sourceText:    occurrenceSourceText,
			sourcePath:    occurrencePath,
			targetText:    body.Text,
			targetLocale:  targetLocale,
			maxLength:     occurrenceMaxLength,
			messageFormat: occurrenceMessageFormat,

			placeholderPatterns: occurrencePlaceholderPatterns,
		}
		if body.Group != nil {
			if err = editorCatValidateTargetText(validation, body.QA != nil && body.QA.Overridden); err != nil {
				return nil, 0, err
			}
		}
		if err = editorCatRejectMustFix(qaPolicy, validation); err != nil {
			return nil, 0, err
		}
		if body.Approve != nil && *body.Approve {
			if err = editorCatRejectMissingPluralForms(validation); err != nil {
				return nil, 0, err
			}
		}
		qaCheck := runEditorCatQaCheck(editorCatQaCheckInput{
			validation: validation,
			policy:     qaPolicy,
			trigger:    qaTrigger,
			report:     body.QA,
		})
		var before *editorCatTranslationSnapshot
		before, err = lockEditorCatTranslation(r.Context(), tx, actor.organizationID, occurrenceID, targetLocale)
		if err != nil {
			return nil, 0, err
		}
		if base := body.BaseVersion; base != nil && (body.Group == nil || occurrenceID == keyID) {
			if before == nil && *base != 0 {
				return nil, 0, editorCatFailure(404, "translation_key_not_found", "Translation deleted")
			}
			if before != nil && *base != before.version && before.text != body.Text {
				return nil, 0, editorCatFailure(409, "stale_base", "Translation changed")
			}
		}
		approving := body.Approve != nil && *body.Approve
		switch editorCatSaveOverExisting(before, body.Text, approving, actor.canApproveLocale(targetLocale)) {
		case editorCatSaveUnchanged:
			// Identical text: keep the row, its status and its review as they are.
			savedIDs = append(savedIDs, occurrenceID)
			savedPaths = append(savedPaths, occurrencePath)
			if occurrenceID == keyID || saved.ExternalTranslationID == nil {
				saved = editorCatTranslationFromSnapshot(before)
			}
			continue
		case editorCatSaveApprovedRefused:
			if body.Group != nil {
				// Grouped saves leave approved occurrences alone unless the actor can approve.
				skippedApproved = true
				continue
			}
			return nil, 0, editorCatFailure(409, "cat_translation_approved", "This translation is approved. Ask a reviewer for this language to change it.")
		}
		var written editorCatManualTranslationRow
		written, err = writeEditorCatManualTranslation(r.Context(), tx, editorCatManualTranslationWrite{
			organizationID: actor.organizationID,
			projectID:      project.ID,
			keyID:          occurrenceID,
			targetLocale:   targetLocale,
			text:           body.Text,
			status:         status,
			reviewedBy:     reviewedBy,
			reviewedAt:     reviewedAt,
			sourcePath:     sourcePath,
			before:         before,
		})
		if err != nil {
			return nil, 0, err
		}
		id, text, savedStatus, afterVersion := written.id, written.text, written.status, written.version
		occurrencePath = written.sourcePath
		var revisionID string
		revisionID, err = recordEditorCatRevision(r.Context(), tx, actor.organizationID, editorCatRevisionWrite{
			translationID: id,
			before:        before,
			afterText:     text,
			afterStatus:   savedStatus,
			actorUserID:   actor.userID,
			operationID:   operationID,
			qaCheck:       encodeRevisionQaCheck(qaCheck),
		})
		if err != nil {
			return nil, 0, err
		}
		payload := map[string]any{
			"projectId": project.ID, "segmentId": occurrenceID, "sourcePath": occurrencePath, "targetLocale": targetLocale,
			"groupId": groupID, "nextStatus": savedStatus,
		}
		addEditorCatVersionFields(payload, before, afterVersion)
		if revisionID != "" {
			payload["revisionId"] = revisionID
			qaCheck.qaActivityFields(payload)
		}
		activities = append(activities, editorCatActivityRow{segmentID: occurrenceID, payload: payload})
		if savedStatus == "approved" {
			approvedTranslationIDs = append(approvedTranslationIDs, id)
		}
		savedIDs = append(savedIDs, occurrenceID)
		savedPaths = append(savedPaths, occurrencePath)
		if occurrenceID == keyID || saved.ExternalTranslationID == nil {
			saved = editorCatTranslation{
				Text:                  text,
				ExternalTranslationID: &id,
				IsApproved:            savedStatus == "approved",
				Status:                savedStatus,
			}
			saved.setVersion(afterVersion)
		}
	}
	if len(savedIDs) == 0 {
		if skippedApproved {
			return nil, 0, editorCatFailure(409, "cat_translation_approved", "These translations are approved or locked. Ask a reviewer for this language to change them.")
		}
		return nil, 0, editorCatFailure(409, "cat_segment_locked", "Segment is locked")
	}
	// Each event carries the operation's size, not its members: undo finds them through
	// revisions.operation_id, and a list on every event would grow with the square of the count.
	if operationID != "" {
		for _, activity := range activities {
			activity.payload["operationId"] = operationID
			activity.payload["operationMemberCount"] = len(activities)
		}
	}
	insertEditorCatActivities(r.Context(), tx, actor, "string_segment_translation_updated", activities)
	// Approved text goes into the project's writable memories with the approval; a memory
	// failure is logged and never fails the save.
	projectmemory.WriteApprovedTranslationsBestEffort(r.Context(), tx, actor.organizationID, project.ID, approvedTranslationIDs)
	if err = tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	if body.Approve != nil && *body.Approve {
		for i, occurrenceID := range savedIDs {
			api.recordEditorCatSegmentActivity(r, actor, project, editorCatSegmentActivity{
				eventType:    "string_segment_approved",
				segmentID:    occurrenceID,
				sourcePath:   savedPaths[i],
				targetLocale: targetLocale,
			})
		}
	}
	noteRequest(r, "target_locale", targetLocale, "translation_status", saved.Status, "occurrences", len(savedIDs))
	return map[string]any{"translation": saved, "updatedCount": len(savedIDs)}, 200, nil
}

type editorCatStatusInput struct {
	SourcePath       string `json:"sourcePath"`
	TargetLocale     string `json:"targetLocale"`
	ExternalStringID string `json:"externalStringId"`
	Status           string `json:"status"`
	// BaseVersion is the version of the translation the client showed. This route sends no
	// text, so any change since then is refused with stale_base: nobody approves text they
	// never saw. Older clients leave it out and change the status of whatever is stored.
	BaseVersion *int64 `json:"baseVersion,omitempty"`
	// sendBack marks a reviewer sending the string back to its translator (editor-cat-send-back.go):
	// only a translated string goes back, and the activity event says so.
	sendBack bool
}

func (api *editorCatAPI) updateTranslationStatus(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.canEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatStatusInput
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	return api.applyStatus(r, actor, project, body)
}

func (api *editorCatAPI) applyStatus(r *http.Request, actor editorCatActor, project editorCatProject, body editorCatStatusInput) (any, int, error) {
	switch body.Status {
	case "needs_review", "approved", "rejected":
	default:
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if body.BaseVersion != nil && *body.BaseVersion < 0 {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	statusLocale := trimEditorCat(body.TargetLocale)
	if !actor.canEditLocale(statusLocale) || ((body.Status == "approved" || body.Status == "rejected") && !actor.canApproveLocale(statusLocale)) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := api.rejectIfLocked(r, actor, project, trimEditorCat(body.TargetLocale), []string{trimEditorCat(body.ExternalStringID)}); err != nil {
		return nil, 0, err
	}
	keyID, err := api.requireTranslationKey(r, actor, project, trimEditorCat(body.SourcePath), body.ExternalStringID)
	if err != nil {
		return nil, 0, err
	}
	if err := api.rejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	if err := requireTranslatorTaskKeys(r.Context(), api.pool, actor, project.ID, statusLocale, []string{keyID}); err != nil {
		return nil, 0, err
	}
	var reviewedAt *time.Time
	var reviewedBy *string
	if body.Status == "approved" || body.Status == "rejected" {
		now := time.Now().UTC()
		reviewedAt = &now
		reviewedBy = &actor.userID
	}
	tx, err := api.pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if err = synctag.Tag(r.Context(), tx, actor.syncTags()); err != nil {
		return nil, 0, err
	}
	before, err := lockEditorCatTranslation(r.Context(), tx, actor.organizationID, keyID, trimEditorCat(body.TargetLocale))
	if err != nil {
		return nil, 0, err
	}
	if base := body.BaseVersion; base != nil && before != nil && *base != before.version {
		return nil, 0, editorCatFailure(409, "stale_base", "Translation changed")
	}
	if body.sendBack && (before == nil || strings.TrimSpace(before.text) == "") {
		return nil, 0, errEditorCatSendBackUntranslated()
	}
	var id, text, status string
	err = tx.QueryRow(r.Context(), `
        update project_translations
        set status=$5, reviewed_at=$6, reviewed_by_user_id=$7, updated_at=now()
        where organization_id=$1 and project_id=$2 and translation_key_id=$3 and target_locale=$4
        returning id, text, status`,
		actor.organizationID, project.ID, keyID, trimEditorCat(body.TargetLocale), body.Status, reviewedAt, reviewedBy,
	).Scan(&id, &text, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(400, "translation_key_not_found", "Translation key not found")
	}
	if err != nil {
		return nil, 0, err
	}
	qaPolicy, err := loadEditorCatQaPolicy(r.Context(), tx, actor.organizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}
	validation, err := loadEditorCatValidationInput(r.Context(), tx, actor.organizationID, project.ID, keyID, trimEditorCat(body.SourcePath), text, trimEditorCat(body.TargetLocale))
	if err != nil {
		return nil, 0, err
	}
	// Approving needs the text to pass the must-fix checks, whoever saved it.
	if status == "approved" {
		if strings.TrimSpace(text) == "" {
			return nil, 0, errEditorCatEmptyApproval()
		}
		if err = editorCatRejectMustFix(qaPolicy, validation); err != nil {
			return nil, 0, err
		}
		if err = editorCatRejectMissingPluralForms(validation); err != nil {
			return nil, 0, err
		}
	}
	if _, err = recordEditorCatRevision(r.Context(), tx, actor.organizationID, editorCatRevisionWrite{
		translationID: id,
		before:        before,
		afterText:     text,
		afterStatus:   status,
		actorUserID:   actor.userID,
		qaCheck: encodeRevisionQaCheck(runEditorCatQaCheck(editorCatQaCheckInput{
			validation: validation,
			policy:     qaPolicy,
			trigger:    "editor_status",
		})),
	}); err != nil {
		return nil, 0, err
	}
	if status == "approved" {
		projectmemory.WriteApprovedTranslationsBestEffort(r.Context(), tx, actor.organizationID, project.ID, []string{id})
	}
	// A string sent back goes to its translator, and their done task that holds it opens again
	// so they can fix it, in the same transaction (editor-cat-send-back.go).
	var sentBack sentBackOutcome
	if body.sendBack {
		sentBack, err = returnSentBackString(r.Context(), tx, actor, project.ID, id, keyID, trimEditorCat(body.TargetLocale))
		if err != nil {
			return nil, 0, err
		}
	}
	if err = tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	sourcePath := trimEditorCat(body.SourcePath)
	targetLocale := trimEditorCat(body.TargetLocale)
	if sentBack.reopened != nil {
		api.recordSentBackTaskReopened(r.Context(), actor, project.ID, keyID, targetLocale, *sentBack.reopened)
	}
	if status == "approved" {
		api.recordEditorCatSegmentActivity(r, actor, project, editorCatSegmentActivity{
			eventType:    "string_segment_approved",
			segmentID:    keyID,
			sourcePath:   sourcePath,
			targetLocale: targetLocale,
		})
	} else {
		extra := map[string]any{"nextStatus": status}
		if body.sendBack {
			extra["sentBack"] = true
		}
		api.recordEditorCatSegmentActivity(r, actor, project, editorCatSegmentActivity{
			eventType:    "string_segment_status_changed",
			segmentID:    keyID,
			sourcePath:   sourcePath,
			targetLocale: targetLocale,
			extra:        extra,
		})
	}
	noteRequest(r, "target_locale", targetLocale, "translation_status", status)
	result := map[string]any{"translation": editorCatTranslation{
		Text:                  text,
		ExternalTranslationID: &id,
		IsApproved:            status == "approved",
		Status:                status,
	}}
	if body.sendBack {
		result[sentBackOutcomeField] = sentBack
	}
	return result, 200, nil
}

type editorCatCommentInput struct {
	SourcePath       string  `json:"sourcePath"`
	TargetLocale     string  `json:"targetLocale"`
	ExternalStringID string  `json:"externalStringId"`
	Text             string  `json:"text"`
	Type             *string `json:"type"`
	// Reply to this root comment's thread.
	ParentCommentID  *string  `json:"parentCommentId"`
	MentionedUserIDs []string `json:"mentionedUserIds"`
	commentID        string
}

func (api *editorCatAPI) saveComment(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.canEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatCommentInput
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	return api.applyComment(r, actor, project, body)
}

func (api *editorCatAPI) applyComment(r *http.Request, actor editorCatActor, project editorCatProject, body editorCatCommentInput) (any, int, error) {
	if body.Type != nil && *body.Type == "issue" {
		return nil, 0, editorCatFailure(400, "native_cat_issue_unsupported", "Native CAT issues are tracked in Issues.")
	}
	if !actor.canEditLocale(trimEditorCat(body.TargetLocale)) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	text := trimEditorCat(body.Text)
	if text == "" || len(text) > 16384 {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	keyID, err := api.requireTranslationKey(r, actor, project, trimEditorCat(body.SourcePath), body.ExternalStringID)
	if err != nil {
		return nil, 0, err
	}
	if err := api.rejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	targetLocale := trimEditorCat(body.TargetLocale)
	parentID, err := api.requireCommentThreadRoot(r.Context(), actor, project, keyID, targetLocale, body.ParentCommentID)
	if err != nil {
		return nil, 0, err
	}
	mentionedUserIDs := normalizeEditorCatMentionIDs(body.MentionedUserIDs)
	mentionedJSON, err := json.Marshal(mentionedUserIDs)
	if err != nil {
		return nil, 0, err
	}
	if body.commentID == "" {
		body.commentID = uuid.NewString()
	}
	var comment editorCatComment
	var created time.Time
	var locale string
	err = synctag.InTx(r.Context(), api.pool, actor.syncTags(), func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `
            insert into project_translation_comments (
                organization_id, project_id, translation_key_id, target_locale, type, status, text, author_user_id,
                parent_id, mentioned_user_ids, id
            ) values ($1,$2,$3,$4,'comment',null,$5,$6,$7,$8::jsonb,$9) on conflict (id) do nothing
            returning id, type, status, text, created_at, target_locale`,
			actor.organizationID, project.ID, keyID, targetLocale, text, actor.userID, parentID, string(mentionedJSON), body.commentID,
		).Scan(&comment.ExternalCommentID, &comment.Type, &comment.Status, &comment.Text, &created, &locale)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(400, "invalid_comment_id", "Comment already exists")
	}
	if err != nil {
		return nil, 0, err
	}
	comment.AuthorUserID = &actor.userID
	comment.ParentCommentID = parentID
	comment.CanResolve = actor.canResolveComment(comment.Type, comment.AuthorUserID, parentID, locale)
	comment.MentionedUserIDs = mentionedUserIDs
	createdAt := formatGlossaryTime(created)
	comment.CreatedAt = &createdAt
	comment.Locale = &locale
	var first, last, email *string
	_ = api.pool.QueryRow(r.Context(), `select first_name, last_name, email from users where id=$1`, actor.userID).Scan(&first, &last, &email)
	comment.Author = formatEditorCatAuthor(first, last, email)
	api.recordEditorCatSegmentActivity(r, actor, project, editorCatSegmentActivity{
		eventType:    "string_segment_commented",
		segmentID:    keyID,
		sourcePath:   trimEditorCat(body.SourcePath),
		targetLocale: trimEditorCat(body.TargetLocale),
	})
	api.notifyStringComment(r, stringCommentNotification{
		organizationID:   actor.organizationID,
		projectID:        project.ID,
		actorUserID:      actor.userID,
		commentID:        comment.ExternalCommentID,
		threadRootID:     threadRootID(parentID, comment.ExternalCommentID),
		translationKeyID: keyID,
		sourcePath:       trimEditorCat(body.SourcePath),
		targetLocale:     targetLocale,
		text:             text,
		mentionedUserIDs: mentionedUserIDs,
	})
	return map[string]any{"comment": comment}, 200, nil
}

func (api *editorCatAPI) resolveComment(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.canEditAnyLocale() {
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
	err = api.pool.QueryRow(r.Context(), `
        select type, coalesce(status,''), author_user_id, translation_key_id, target_locale
        from project_translation_comments
        where id=$1 and organization_id=$2 and project_id=$3`, commentID, actor.organizationID, project.ID,
	).Scan(&existingType, &status, &authorID, &translationKeyID, &commentLocale)
	if err == nil && existingType == "comment" {
		return api.setCommentThreadResolved(r, actor, project, commentID, true)
	}
	if errors.Is(err, pgx.ErrNoRows) || existingType != "issue" || status == "resolved" {
		return nil, 0, editorCatFailure(400, "native_cat_issue_unsupported", "Native CAT issues are tracked in Issues. Resolve them from the Issues section.")
	}
	if err != nil {
		return nil, 0, err
	}
	if !actor.canResolveComment(existingType, authorID, nil, commentLocale) {
		return nil, 0, editorCatFailure(400, "native_cat_issue_unsupported", "Native CAT issues are tracked in Issues. Resolve them from the Issues section.")
	}
	if err := api.rejectProtectedKey(r.Context(), project.ID, translationKeyID); err != nil {
		return nil, 0, err
	}
	var comment editorCatComment
	var created time.Time
	var locale string
	var first, last, email *string
	err = synctag.InTx(r.Context(), api.pool, synctag.UserOrSystem(actor.userID), func(tx pgx.Tx) error {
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
	_ = api.pool.QueryRow(r.Context(), `
        select u.first_name, u.last_name, u.email
        from project_translation_comments c
        left join users u on u.id = c.author_user_id
        where c.id=$1`, commentID).Scan(&first, &last, &email)
	comment.Author = formatEditorCatAuthor(first, last, email)
	return map[string]any{"comment": comment}, 200, nil
}

func (api *editorCatAPI) setHidden(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.canManageSegments() {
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
	if err := api.rejectProtectedKeys(r.Context(), project.ID, ids); err != nil {
		return nil, 0, err
	}
	// A person's choice, so a repository sync no longer owns the hidden state.
	sql := `update project_translation_keys set is_hidden=$4, hidden_by_sync_at=null, updated_at=now()
        where organization_id=$1 and project_id=$2 and id = any($3::uuid[])`
	args := []any{actor.organizationID, project.ID, ids, body.IsHidden}
	if !isEditorCatAllFiles(body.SourcePath) {
		args = append(args, trimEditorCat(body.SourcePath))
		sql += editorCatSourcePathScopeSQL("project_translation_keys", 5)
	}
	var tag pgconn.CommandTag
	err := synctag.InTx(r.Context(), api.pool, synctag.UserOrSystem(actor.userID), func(tx pgx.Tx) error {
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
	api.recordEditorCatSegmentActivity(r, actor, project, editorCatSegmentActivity{
		eventType:  eventType,
		segmentID:  ids[0],
		segmentIDs: ids,
		sourcePath: trimEditorCat(body.SourcePath),
		itemCount:  int(tag.RowsAffected()),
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
	if !actor.canManageSegments() {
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
	tx, err := api.pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if err = synctag.Tag(r.Context(), tx, synctag.UserOrSystem(actor.userID)); err != nil {
		return nil, 0, err
	}
	if project.Source == "native" {
		if err := lockEditorCatKeys(r.Context(), tx, actor, project, ids); err != nil {
			return nil, 0, err
		}
	}
	if !body.IsLocked {
		unlocked, err := deleteEditorCatSegmentLocks(r.Context(), tx, actor.organizationID, project.ID, targetLocale, ids)
		if err != nil {
			return nil, 0, err
		}
		if err = tx.Commit(r.Context()); err != nil {
			return nil, 0, err
		}
		if len(unlocked) > 0 {
			api.recordEditorCatSegmentActivity(r, actor, project, editorCatSegmentActivity{
				eventType:    "string_segment_unlocked",
				segmentID:    unlocked[0],
				segmentIDs:   unlocked,
				sourcePath:   trimEditorCat(body.SourcePath),
				targetLocale: targetLocale,
				itemCount:    len(unlocked),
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
		actor.organizationID, project.ID, targetLocale, ids, actor.userID)
	if err != nil {
		return nil, 0, err
	}
	if err = tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	api.recordEditorCatSegmentActivity(r, actor, project, editorCatSegmentActivity{
		eventType:    "string_segment_locked",
		segmentID:    ids[0],
		segmentIDs:   ids,
		sourcePath:   trimEditorCat(body.SourcePath),
		targetLocale: targetLocale,
		itemCount:    len(ids),
	})
	return map[string]any{"contentEditorSegmentLock": map[string]any{"updatedCount": len(ids), "isLocked": true}}, 200, nil
}

func (api *editorCatAPI) setMaxLength(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.canManageSegments() {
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
	if body.MaxLength != nil && (*body.MaxLength < 1 || *body.MaxLength > 100_000) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	keyID, err := api.requireTranslationKey(r, actor, project, trimEditorCat(body.SourcePath), body.ExternalStringID)
	if err != nil {
		return nil, 0, editorCatFailure(404, "translation_key_not_found", "Translation key not found")
	}
	if err := api.rejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	var saved *int
	err = synctag.InTx(r.Context(), api.pool, synctag.UserOrSystem(actor.userID), func(tx pgx.Tx) error {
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
	if !actor.canEdit() {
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
	keyID, err := api.requireTranslationKey(r, actor, project, trimEditorCat(sourcePath), externalStringID)
	if err != nil {
		return nil, 0, editorCatFailure(400, "key_not_found", "Translation key not found")
	}
	if err := api.rejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	var metadata []byte
	var key, sourceText string
	err = api.pool.QueryRow(r.Context(), `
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
	err = synctag.InTx(r.Context(), api.pool, synctag.UserOrSystem(actor.userID), func(tx pgx.Tx) error {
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
	if !actor.canEdit() {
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
	if (body.Status == "approved" || body.Status == "rejected") && !actor.canApproveLocale(targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := api.rejectProtectedBranchQuery(r, project.ID); err != nil {
		return nil, 0, err
	}
	sourceFile, _ := api.sourceFileID(r, actor, project, sourcePath)
	ids := []string{binaryEditorCatStringID(sourceFile, sourcePath), "binary:" + sourcePath, "image:" + sourcePath, "video:" + sourcePath}
	if err := api.rejectIfLocked(r, actor, project, targetLocale, ids); err != nil {
		return nil, 0, err
	}
	table := "project_image_variants"
	if editorCatSourceKind(sourcePath) == editorCatKindVideo {
		table = "project_video_variants"
	}
	var boundFileID *string
	boundErr := api.pool.QueryRow(r.Context(), `
        select repository_source_file_id::text from `+table+`
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4`,
		actor.organizationID, project.ID, sourcePath, targetLocale,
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
		reviewedBy = &actor.userID
	}
	var id, status string
	var storedFileID *string
	err := api.pool.QueryRow(r.Context(), `
        update `+table+`
        set status=$5, reviewed_at=$6, reviewed_by_user_id=$7, updated_at=now()
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4
          and (
            $8 = ''
            or repository_source_file_id is null
            or repository_source_file_id = nullif($8, '')::uuid
          )
        returning id, status, stored_file_id`,
		actor.organizationID, project.ID, sourcePath, targetLocale, body.Status, reviewedAt, reviewedBy, strings.TrimSpace(sourceFile),
	).Scan(&id, &status, &storedFileID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(400, "variant_not_found", "File variant not found")
	}
	if err != nil {
		return nil, 0, err
	}
	var asset *string
	if storedFileID != nil && *storedFileID != "" {
		url := editorCatAssetPath(actor.organizationSlug, project.ID, *storedFileID)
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

func (api *editorCatAPI) rejectIfLocked(r *http.Request, actor editorCatActor, project editorCatProject, targetLocale string, ids []string) error {
	ids = uniqueEditorCatIDs(ids, editorCatMaxHiddenBatch)
	if targetLocale == "" || len(ids) == 0 {
		return nil
	}
	var count int
	err := api.pool.QueryRow(r.Context(), `
        select count(*) from project_cat_segment_locks
        where organization_id=$1 and project_id=$2 and target_locale=$3 and external_string_id = any($4::text[])`,
		actor.organizationID, project.ID, targetLocale, ids).Scan(&count)
	if err != nil {
		return err
	}
	if count > 0 {
		return editorCatFailure(409, "cat_segment_locked", "This string is locked")
	}
	return nil
}

type editorCatSegmentActivity struct {
	eventType    string
	segmentID    string
	segmentIDs   []string
	sourcePath   string
	targetLocale string
	itemCount    int
	extra        map[string]any
}

func (api *editorCatAPI) recordEditorCatSegmentActivity(r *http.Request, actor editorCatActor, project editorCatProject, activity editorCatSegmentActivity) {
	sourcePath := trimEditorCat(activity.sourcePath)
	fileName := filenameFromSourcePath(sourcePath)
	payload := map[string]any{
		"fileName":   fileName,
		"name":       fileName,
		"projectId":  project.ID,
		"segmentId":  activity.segmentID,
		"sourcePath": sourcePath,
	}
	if locale := trimEditorCat(activity.targetLocale); locale != "" {
		payload["targetLocale"] = locale
	}
	if activity.itemCount > 1 {
		payload["itemCount"] = activity.itemCount
	}
	if len(activity.segmentIDs) > 1 {
		payload["segmentIds"] = activity.segmentIDs
	}
	for key, value := range activity.extra {
		payload[key] = value
	}
	if groupID, err := queryEditorCatGroupID(r.Context(), api.pool, actor.organizationID, project.ID, activity.segmentID); err == nil && groupID != "" {
		payload["groupId"] = groupID
	} else if err != nil {
		slog.ErrorContext(r.Context(), "editor_cat_activity_group_id_failed", "event_type", activity.eventType)
	}
	encoded, err := json.Marshal(payload)
	if err != nil {
		slog.ErrorContext(r.Context(), "editor_cat_activity_encode_failed", "event_type", activity.eventType)
		return
	}
	_, err = api.pool.Exec(r.Context(), `
        insert into organization_activity_events (
            organization_id, actor_kind, actor_user_id, event_type, target_kind, target_id, payload
        ) values ($1,'user',$2,$3,'string_segment',$4,$5::jsonb)`,
		actor.organizationID, actor.userID, activity.eventType, activity.segmentID, encoded,
	)
	if err != nil {
		slog.ErrorContext(r.Context(), "editor_cat_activity_insert_failed", "event_type", activity.eventType)
	}
}

func uniqueEditorCatIDs(values []string, max int) []string {
	seen := map[string]bool{}
	ids := make([]string, 0, len(values))
	for _, value := range values {
		id := canonicalEditorCatID(value)
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		ids = append(ids, id)
		if len(ids) >= max {
			break
		}
	}
	return ids
}

func (api *editorCatAPI) rejectProtectedKey(ctx context.Context, projectID, keyID string) error {
	return api.rejectProtectedKeys(ctx, projectID, []string{keyID})
}

func (api *editorCatAPI) rejectProtectedKeys(ctx context.Context, projectID string, keyIDs []string) error {
	if len(keyIDs) == 0 {
		return nil
	}
	var protected bool
	err := api.pool.QueryRow(ctx, `
		select exists (
			select 1
			from project_translation_keys k
			join project_branches b
				on b.project_id = k.project_id and b.name = k.branch_name
				and b.status = 'active' and b.is_protected
			where k.project_id = $1 and k.id = any($2::uuid[])
		)`, projectID, keyIDs).Scan(&protected)
	if err != nil || !protected {
		return err
	}
	return editorCatFailure(http.StatusConflict, "protected_branch", "This branch is protected.")
}

func (api *editorCatAPI) rejectProtectedBranchQuery(r *http.Request, projectID string) error {
	name := nativeproject.ResolveBranchName(r.URL.Query().Get("branch"))
	var protected bool
	err := api.pool.QueryRow(r.Context(), `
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

type editorCatManualTranslationWrite struct {
	organizationID, projectID, keyID, targetLocale string
	text, status                                   string
	reviewedBy                                     *string
	reviewedAt                                     *time.Time
	// sourcePath is returned when the key has no source file.
	sourcePath string
	// before is the locked row the write replaces, or nil when there is none.
	before *editorCatTranslationSnapshot
}

type editorCatManualTranslationRow struct {
	id, text, status, sourcePath string
	version                      int64
}

// writeEditorCatManualTranslation writes a person's translation of a key, creating the row
// when the key has none in the locale. The caller holds the row lock from
// lockEditorCatTranslation and records the revision.
func writeEditorCatManualTranslation(ctx context.Context, tx pgx.Tx, write editorCatManualTranslationWrite) (editorCatManualTranslationRow, error) {
	var row editorCatManualTranslationRow
	err := tx.QueryRow(ctx, `
            with saved as (
                insert into project_translations (
                    organization_id, project_id, translation_key_id, target_locale, text, status, provenance,
                    reviewed_by_user_id, reviewed_at
                    , origin
                ) values ($1,$2,$3,$4,$5,$6,'manual',$7,$8,$10::text::project_translation_origin)
                on conflict (translation_key_id, target_locale) do update set
                    text=excluded.text,
                    status=excluded.status,
                    provenance=excluded.provenance,
                    origin=excluded.origin,
                    reviewed_by_user_id=excluded.reviewed_by_user_id,
                    reviewed_at=excluded.reviewed_at,
                    updated_at=now()
                returning id, text, status, version
            )
            select saved.id, saved.text, saved.status, saved.version, coalesce(f.source_path, $9)
            from saved
            join project_translation_keys k on k.id=$3
            left join repository_source_files f on f.id=k.repository_source_file_id`,
		write.organizationID, write.projectID, write.keyID, write.targetLocale, write.text, write.status,
		write.reviewedBy, write.reviewedAt, write.sourcePath,
		translationorigin.Next(write.before.originPrevious(), translationorigin.WriterPerson, write.text),
	).Scan(&row.id, &row.text, &row.status, &row.version, &row.sourcePath)
	return row, err
}

type editorCatSaveDecision int

const (
	editorCatSaveWrite editorCatSaveDecision = iota
	// editorCatSaveUnchanged: the text is what the row already holds and the save does not
	// approve, so nothing is written and the status stays.
	editorCatSaveUnchanged
	// editorCatSaveApprovedRefused: the row is approved and the actor cannot approve in the
	// locale, so new text would replace reviewed text. Approved text stays live.
	editorCatSaveApprovedRefused
)

// editorCatSaveOverExisting decides how an editor save treats the translation it lands on.
func editorCatSaveOverExisting(before *editorCatTranslationSnapshot, text string, approving, canApprove bool) editorCatSaveDecision {
	if before == nil {
		return editorCatSaveWrite
	}
	if before.text == text && !approving {
		return editorCatSaveUnchanged
	}
	if before.status == "approved" && !canApprove {
		return editorCatSaveApprovedRefused
	}
	return editorCatSaveWrite
}

func editorCatTranslationFromSnapshot(before *editorCatTranslationSnapshot) editorCatTranslation {
	id := before.id
	translation := editorCatTranslation{
		Text:                  before.text,
		ExternalTranslationID: &id,
		IsApproved:            before.status == "approved",
		Status:                before.status,
	}
	translation.setVersion(before.version)
	return translation
}

func (a editorCatActor) syncTags() synctag.Tags {
	return synctag.UserOrSystem(a.userID).WithOperation(a.mutationID)
}
