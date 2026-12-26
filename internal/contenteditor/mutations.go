package contenteditor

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
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/hyperlocalise/hyperlocalise/internal/translationorigin"
	"github.com/jackc/pgx/v5"
)

type Translation struct {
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

// SetVersion sets the translation's sync version and the legacy revision string that mirrors it.
func (t *Translation) SetVersion(version int64) {
	revision := strconv.FormatInt(version, 10)
	t.Version = &version
	t.Revision = &revision
}

// AddVersionFields records the translation's version before and after a write on an
// activity payload. before is nil when the write created the translation. beforeRevision and
// afterRevision repeat the versions as strings until readers move to the version fields.
func AddVersionFields(payload map[string]any, before *TranslationSnapshot, afterVersion int64) {
	payload["afterVersion"] = afterVersion
	payload["afterRevision"] = strconv.FormatInt(afterVersion, 10)
	if before == nil {
		payload["beforeRevision"] = "missing"
		return
	}
	payload["beforeVersion"] = before.version
	payload["beforeRevision"] = strconv.FormatInt(before.version, 10)
}

type Comment struct {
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

func (api *Editor) RequireTranslationKey(r *http.Request, actor Actor, project Project, sourcePath, externalStringID string) (string, error) {
	keyID, err := ParseUUID(externalStringID)
	if err != nil {
		return "", Failure(404, "cat_segment_not_found", "CAT segment not found")
	}
	sql := `select k.id from project_translation_keys k
        where k.id=$1 and k.organization_id=$2 and k.project_id=$3`
	args := []any{keyID, actor.OrganizationID, project.ID}
	if !IsAllFiles(sourcePath) {
		// Match the key's own file path. Resolving a single file id from ?branch=
		// (default main) 404s version-branch keys when the client omits the query.
		sql = `select k.id from project_translation_keys k
            join repository_source_files f on f.id = k.repository_source_file_id
                and f.organization_id = k.organization_id and f.project_id = k.project_id
            where k.id=$1 and k.organization_id=$2 and k.project_id=$3 and f.source_path=$4`
		args = append(args, Trim(sourcePath))
		if actor.TaskScope != nil {
			// A person here through a task is held to the task's branch of the file, which the
			// path alone does not name.
			sql += ` and f.branch_name=$5`
			args = append(args, actor.Branch)
		}
	}
	var found string
	err = api.Pool.QueryRow(r.Context(), sql, args...).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", Failure(404, "cat_segment_not_found", "CAT segment not found")
	}
	return found, err
}

// CommentTarget is what a comment is about: a string, or a file translated as a whole, such as an
// image or a video. One of the ids is set.
type CommentTarget struct {
	KeyID, FileID string
}

// SegmentID is the id the editor knows the string or file by.
func (t CommentTarget) SegmentID() string {
	if t.KeyID != "" {
		return t.KeyID
	}
	return t.FileID
}

// RequireCommentTarget finds the string or whole file a segment id names. A whole file's segment
// id is its source file id.
func (api *Editor) RequireCommentTarget(r *http.Request, actor Actor, project Project, sourcePath, externalStringID string) (CommentTarget, error) {
	keyID, err := api.RequireTranslationKey(r, actor, project, sourcePath, externalStringID)
	if err == nil {
		return CommentTarget{KeyID: keyID}, nil
	}
	var failure *Error
	if !errors.As(err, &failure) || failure.Code != "cat_segment_not_found" || uuid.Validate(Trim(externalStringID)) != nil {
		return CommentTarget{}, err
	}
	branch := ""
	if actor.TaskScope != nil {
		branch = actor.Branch
	}
	var fileID string
	fileErr := api.Pool.QueryRow(r.Context(), `
        select f.id::text from repository_source_files f
        where f.id=$1 and f.organization_id=$2 and f.project_id=$3
            and ($4 = '*' or f.source_path=$4) and ($5 = '' or f.branch_name=$5)
            and not exists (select 1 from project_translation_keys k where k.repository_source_file_id = f.id)`,
		Trim(externalStringID), actor.OrganizationID, project.ID, Trim(sourcePath), branch).Scan(&fileID)
	if errors.Is(fileErr, pgx.ErrNoRows) {
		return CommentTarget{}, err
	}
	if fileErr != nil {
		return CommentTarget{}, fileErr
	}
	return CommentTarget{FileID: fileID}, nil
}

// rejectProtectedCommentTarget refuses a comment on a protected branch.
func (api *Editor) rejectProtectedCommentTarget(ctx context.Context, projectID string, target CommentTarget) error {
	if target.KeyID != "" {
		return api.RejectProtectedKey(ctx, projectID, target.KeyID)
	}
	var protected bool
	err := api.Pool.QueryRow(ctx, `
		select exists (
			select 1
			from repository_source_files f
			join project_branches b
				on b.project_id = f.project_id and b.name = f.branch_name
				and b.status = 'active' and b.is_protected
			where f.project_id = $1 and f.id = $2
		)`, projectID, target.FileID).Scan(&protected)
	if err != nil || !protected {
		return err
	}
	return Failure(http.StatusConflict, "protected_branch", "This branch is protected.")
}

func FormatAuthor(first, last, email *string) *string {
	parts := make([]string, 0, 2)
	if first != nil && Trim(*first) != "" {
		parts = append(parts, Trim(*first))
	}
	if last != nil && Trim(*last) != "" {
		parts = append(parts, Trim(*last))
	}
	name := strings.TrimSpace(strings.Join(parts, " "))
	if name == "" && email != nil {
		name = Trim(*email)
	}
	if name == "" {
		return nil
	}
	return &name
}

type TranslationInput struct {
	SourcePath       string `json:"sourcePath"`
	TargetLocale     string `json:"targetLocale"`
	ExternalStringID string `json:"externalStringId"`
	Text             string `json:"text"`
	Approve          *bool  `json:"approve"`
	// Group writes the translation to every identical source string in this queue scope.
	Group *SaveGroupScope `json:"group"`
	// QA is the editor's save-gate outcome: saved anyway, and failing checks it ran that
	// go-svc cannot re-run. Optional; older clients omit it.
	QA *QaReport `json:"qa"`
	// BaseVersion is the version of the translation the client showed when the person edited or
	// approved it, or 0 when it showed none. Optional; older clients omit it. When it is set and
	// someone else has changed the text since, the save is refused with stale_base. A group save
	// checks it against the row the person saved from only, and the other copies against
	// Group.BaseTexts.
	BaseVersion *int64 `json:"baseVersion,omitempty"`
	// BaseSourceText is the source text the person translated. Optional; older clients omit it.
	// When it is set and the source has changed since, the save is refused with source_changed.
	BaseSourceText *string `json:"baseSourceText,omitempty"`
}

// errEditorCatEmptyApproval refuses to approve a translation with no text: an approved empty
// string would ship as a blank in the approved download.
func errEditorCatEmptyApproval() error {
	return Failure(422, "cat_translation_empty", "Empty translations can't be approved")
}

// RejectMissingPluralForms refuses to approve an ICU plural that has no form for a
// category the target language selects, such as Polish `few` left empty in the editor's form
// fields (which leaves the form out of the saved ICU), or that has a blank case such as
// `other {}`. Drafts may still lack forms; only approval needs every form, so every
// client, Iris included, gets the same answer. Each form
// of a plural stored as a key per form (Android `<plurals>`) is its own translation, and an
// empty one is already refused as cat_translation_empty.
func RejectMissingPluralForms(input ValidationInput) error {
	if segmentvalidate.ParseMessageFormat(input.MessageFormat) == segmentvalidate.MessageFormatI18next {
		return nil
	}
	if forms := segmentvalidate.MissingPluralCases(input.TargetLocale, input.TargetText); len(forms) > 0 {
		return Failure(422, "cat_plural_form_missing", segmentvalidate.MissingPluralMessage(input.TargetLocale, forms))
	}
	// A case that is there but blank, such as `other {}` left empty in the form fields,
	// shows nothing for its numbers.
	if forms := segmentvalidate.EmptyPluralCases(input.TargetLocale, input.TargetText); len(forms) > 0 {
		return Failure(422, "cat_plural_form_missing", segmentvalidate.EmptyPluralMessage(input.TargetLocale, forms))
	}
	return nil
}

func (api *Editor) ApplyTranslation(r *http.Request, actor Actor, project Project, body TranslationInput) (any, int, error) {
	sourcePath := Trim(body.SourcePath)
	targetLocale := Trim(body.TargetLocale)
	if sourcePath == "" || targetLocale == "" || len(body.Text) > 100_000 || (body.BaseVersion != nil && *body.BaseVersion < 0) {
		return nil, 0, Failure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if !actor.CanEditLocale(targetLocale) || (body.Approve != nil && *body.Approve && !actor.CanApproveLocale(targetLocale)) {
		return nil, 0, Failure(403, "forbidden", "Insufficient permissions")
	}
	if body.Approve != nil && *body.Approve && strings.TrimSpace(body.Text) == "" {
		return nil, 0, errEditorCatEmptyApproval()
	}
	if body.Group != nil && (Trim(body.Group.SourcePath) == "" || len(body.Group.SourcePaths) > MaxGroupSaveOccurrences || len(body.Group.OccurrenceIDs) > MaxGroupSaveOccurrences) {
		return nil, 0, Failure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if body.Group == nil {
		if err := api.RejectIfLocked(r, actor, project, targetLocale, []string{Trim(body.ExternalStringID)}); err != nil {
			return nil, 0, err
		}
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, sourcePath, body.ExternalStringID)
	if err != nil {
		if catErr, ok := errors.AsType[*Error](err); ok && catErr.Code == "cat_segment_not_found" {
			return nil, 0, Failure(400, "translation_key_not_found", "Translation key not found")
		}
		return nil, 0, err
	}
	if err := api.RejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	keyIDs := []string{keyID}
	if body.Group != nil {
		keyIDs, err = api.GroupOccurrenceIDs(r, actor, project, keyID, *body.Group, tx)
		if err != nil {
			return nil, 0, err
		}
		keyIDs = UniqueIDs(keyIDs, MaxGroupSaveOccurrences)
	}
	if err = LockKeys(r.Context(), tx, actor, project, keyIDs); err != nil {
		return nil, 0, err
	}
	if body.Group != nil {
		current, err := api.GroupOccurrenceIDs(r, actor, project, keyID, *body.Group, tx)
		if err != nil {
			return nil, 0, err
		}
		keyIDs = UniqueIDs(IntersectIDs(keyIDs, current), MaxGroupSaveOccurrences)
		if len(keyIDs) == 0 {
			keyIDs = []string{keyID}
		}
	}
	if err := RejectProtectedKeys(r.Context(), tx, project.ID, keyIDs); err != nil {
		return nil, 0, err
	}
	// A translator changes only the strings their open tasks give them, in those languages.
	keyIDs, err = HoldTranslatorSaveToTasks(r.Context(), tx, actor, project.ID, targetLocale, keyID, keyIDs)
	if err != nil {
		return nil, 0, err
	}
	lockedIDs, err := LockedKeyIDs(r, tx, actor, project, targetLocale, keyIDs)
	if err != nil {
		return nil, 0, err
	}
	if body.Group == nil && lockedIDs[CanonicalID(keyID)] {
		return nil, 0, Failure(409, "cat_segment_locked", "Segment is locked")
	}
	// A string is translated once its source text is approved. Copies that wait are left alone.
	waiting, err := sourcereview.Awaiting(r.Context(), tx, project.ID, keyIDs)
	if err != nil {
		return nil, 0, err
	}
	if waiting[CanonicalID(keyID)] {
		return nil, 0, Failure(409, sourcereview.PendingCode, sourcereview.PendingMessage)
	}
	for id := range waiting {
		lockedIDs[id] = true
	}
	// Before the translation's version: a source change also bumps that, by marking it outdated.
	if err = rejectChangedSource(r.Context(), tx, keyID, body.BaseSourceText); err != nil {
		return nil, 0, err
	}
	var stale staleCopies
	status := "draft"
	var reviewedAt *time.Time
	var reviewedBy *string
	if body.Approve != nil && *body.Approve {
		status = "approved"
		now := time.Now().UTC()
		reviewedAt = &now
		reviewedBy = &actor.UserID
	}
	groupID, err := QueryGroupID(r.Context(), tx, actor.OrganizationID, project.ID, keyID)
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
	qaPolicy, err := LoadQaPolicy(r.Context(), tx, actor.OrganizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}
	qaTrigger := "editor_save"
	if body.Approve != nil && *body.Approve {
		qaTrigger = "editor_approve"
	}
	var saved Translation
	skippedApproved := false
	savedIDs := make([]string, 0, len(keyIDs))
	activities := make([]ActivityRow, 0, len(keyIDs))
	savedPaths := make([]string, 0, len(keyIDs))
	approvedTranslationIDs := []string{}
	for _, occurrenceID := range keyIDs {
		if lockedIDs[CanonicalID(occurrenceID)] {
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
			actor.OrganizationID, project.ID, occurrenceID, sourcePath,
		).Scan(&occurrenceSourceText, &occurrencePath, &occurrenceMaxLength, &occurrenceMessageFormat, &occurrencePlaceholderPatterns)
		if err != nil {
			return nil, 0, err
		}
		validation := ValidationInput{
			SourceText:    occurrenceSourceText,
			SourcePath:    occurrencePath,
			TargetText:    body.Text,
			TargetLocale:  targetLocale,
			MaxLength:     occurrenceMaxLength,
			MessageFormat: occurrenceMessageFormat,

			PlaceholderPatterns: occurrencePlaceholderPatterns,
		}
		if body.Group != nil {
			if err = validateTargetText(validation, body.QA != nil && body.QA.Overridden); err != nil {
				return nil, 0, err
			}
		}
		if err = RejectMustFix(qaPolicy, validation); err != nil {
			return nil, 0, err
		}
		if body.Approve != nil && *body.Approve {
			if err = RejectMissingPluralForms(validation); err != nil {
				return nil, 0, err
			}
		}
		qaCheck := RunQaCheck(QaCheckInput{
			Validation: validation,
			Policy:     qaPolicy,
			Trigger:    qaTrigger,
			Report:     body.QA,
		})
		var before *TranslationSnapshot
		before, err = LockTranslation(r.Context(), tx, actor.OrganizationID, occurrenceID, targetLocale)
		if err != nil {
			return nil, 0, err
		}
		if base := body.BaseVersion; base != nil && (body.Group == nil || occurrenceID == keyID) {
			if before == nil && *base != 0 {
				return nil, 0, Failure(404, "translation_key_not_found", "Translation deleted")
			}
			if before != nil && *base != before.version && before.Text != body.Text {
				stale.add(occurrenceID, before)
				continue
			}
		}
		approving := body.Approve != nil && *body.Approve
		switch saveOverExisting(before, body.Text, approving, actor.CanApproveLocale(targetLocale)) {
		case saveUnchanged:
			// Identical text: keep the row, its status and its review as they are.
			savedIDs = append(savedIDs, occurrenceID)
			savedPaths = append(savedPaths, occurrencePath)
			if occurrenceID == keyID || saved.ExternalTranslationID == nil {
				saved = translationFromSnapshot(before)
			}
			continue
		case saveApprovedRefused:
			if body.Group != nil {
				// Grouped saves leave approved occurrences alone unless the actor can approve.
				skippedApproved = true
				continue
			}
			return nil, 0, Failure(409, "cat_translation_approved", "This translation is approved. Ask a reviewer for this language to change it.")
		}
		if body.Group != nil && body.Group.isUnseen(before) {
			stale.add(occurrenceID, before)
			continue
		}
		var written manualTranslationRow
		written, err = WriteManualTranslation(r.Context(), tx, ManualTranslationWrite{
			OrganizationID: actor.OrganizationID,
			ProjectID:      project.ID,
			KeyID:          occurrenceID,
			TargetLocale:   targetLocale,
			Text:           body.Text,
			Status:         status,
			ReviewedBy:     reviewedBy,
			ReviewedAt:     reviewedAt,
			SourcePath:     sourcePath,
			Before:         before,
		})
		if err != nil {
			return nil, 0, err
		}
		id, text, savedStatus, afterVersion := written.ID, written.Text, written.Status, written.Version
		occurrencePath = written.SourcePath
		var revisionID string
		revisionID, err = RecordRevision(r.Context(), tx, actor.OrganizationID, RevisionWrite{
			TranslationID: id,
			Before:        before,
			AfterText:     text,
			AfterStatus:   savedStatus,
			ActorUserID:   actor.UserID,
			OperationID:   operationID,
			QaCheck:       EncodeRevisionQaCheck(qaCheck),
		})
		if err != nil {
			return nil, 0, err
		}
		payload := map[string]any{
			"projectId": project.ID, "segmentId": occurrenceID, "sourcePath": occurrencePath, "targetLocale": targetLocale,
			"groupId": groupID, "nextStatus": savedStatus,
		}
		AddVersionFields(payload, before, afterVersion)
		if revisionID != "" {
			payload["revisionId"] = revisionID
			qaCheck.QaActivityFields(payload)
		}
		activities = append(activities, ActivityRow{SegmentID: occurrenceID, Payload: payload})
		if savedStatus == "approved" {
			approvedTranslationIDs = append(approvedTranslationIDs, id)
		}
		savedIDs = append(savedIDs, occurrenceID)
		savedPaths = append(savedPaths, occurrencePath)
		if occurrenceID == keyID || saved.ExternalTranslationID == nil {
			saved = Translation{
				Text:                  text,
				ExternalTranslationID: &id,
				IsApproved:            savedStatus == "approved",
				Status:                savedStatus,
			}
			saved.SetVersion(afterVersion)
		}
	}
	if stale.count > 0 {
		// Nothing is kept of a group save that would replace a text the person has not seen.
		return nil, 0, stale.failure(r.Context(), tx, targetLocale, len(savedIDs)+stale.count)
	}
	if len(savedIDs) == 0 {
		if skippedApproved {
			return nil, 0, Failure(409, "cat_translation_approved", "These translations are approved or locked. Ask a reviewer for this language to change them.")
		}
		return nil, 0, Failure(409, "cat_segment_locked", "Segment is locked")
	}
	// Each event carries the operation's size, not its members: undo finds them through
	// revisions.operation_id, and a list on every event would grow with the square of the count.
	if operationID != "" {
		for _, activity := range activities {
			activity.Payload["operationId"] = operationID
			activity.Payload["operationMemberCount"] = len(activities)
		}
	}
	InsertActivities(r.Context(), tx, actor, "string_segment_translation_updated", activities)
	// Approved text goes into the project's writable memories with the approval; a memory
	// failure is logged and never fails the save.
	projectmemory.WriteApprovedTranslationsBestEffort(r.Context(), tx, actor.OrganizationID, project.ID, approvedTranslationIDs)
	if err = tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	if body.Approve != nil && *body.Approve {
		for i, occurrenceID := range savedIDs {
			api.RecordSegmentActivity(r, actor, project, SegmentActivity{
				EventType:    "string_segment_approved",
				SegmentID:    occurrenceID,
				SourcePath:   savedPaths[i],
				TargetLocale: targetLocale,
			})
		}
	}
	servicelog.Note(r, "target_locale", targetLocale, "translation_status", saved.Status, "occurrences", len(savedIDs))
	return map[string]any{"translation": saved, "updatedCount": len(savedIDs)}, 200, nil
}

type StatusInput struct {
	SourcePath       string `json:"sourcePath"`
	TargetLocale     string `json:"targetLocale"`
	ExternalStringID string `json:"externalStringId"`
	Status           string `json:"status"`
	// BaseVersion is the version of the translation the client showed. This route sends no
	// text, so any change since then is refused with stale_base: nobody approves text they
	// never saw. Older clients leave it out and change the status of whatever is stored.
	BaseVersion *int64 `json:"baseVersion,omitempty"`
	// BaseSourceText is the source text the client showed, as in TranslationInput.
	BaseSourceText *string `json:"baseSourceText,omitempty"`
	// SendBack marks a reviewer sending the string back to its translator (editor-cat-send-back.go):
	// only a translated string goes back, and the activity event says so.
	SendBack bool `json:"-"`
}

func (api *Editor) ApplyStatus(r *http.Request, actor Actor, project Project, body StatusInput) (any, int, error) {
	switch body.Status {
	case "needs_review", "approved", "rejected":
	default:
		return nil, 0, Failure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if body.BaseVersion != nil && *body.BaseVersion < 0 {
		return nil, 0, Failure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	statusLocale := Trim(body.TargetLocale)
	if !actor.CanEditLocale(statusLocale) || ((body.Status == "approved" || body.Status == "rejected") && !actor.CanApproveLocale(statusLocale)) {
		return nil, 0, Failure(403, "forbidden", "Insufficient permissions")
	}
	if err := api.RejectIfLocked(r, actor, project, Trim(body.TargetLocale), []string{Trim(body.ExternalStringID)}); err != nil {
		return nil, 0, err
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, Trim(body.SourcePath), body.ExternalStringID)
	if err != nil {
		return nil, 0, err
	}
	if err := api.RejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	if err := RequireTranslatorTaskKeys(r.Context(), api.Pool, actor, project.ID, statusLocale, []string{keyID}); err != nil {
		return nil, 0, err
	}
	var reviewedAt *time.Time
	var reviewedBy *string
	if body.Status == "approved" || body.Status == "rejected" {
		now := time.Now().UTC()
		reviewedAt = &now
		reviewedBy = &actor.UserID
	}
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if err = synctag.Tag(r.Context(), tx, actor.syncTags()); err != nil {
		return nil, 0, err
	}
	before, err := LockTranslation(r.Context(), tx, actor.OrganizationID, keyID, Trim(body.TargetLocale))
	if err != nil {
		return nil, 0, err
	}
	if err = rejectChangedSource(r.Context(), tx, keyID, body.BaseSourceText); err != nil {
		return nil, 0, err
	}
	if base := body.BaseVersion; base != nil && before != nil && *base != before.version {
		stale := staleCopies{}
		stale.add(keyID, before)
		return nil, 0, stale.failure(r.Context(), tx, statusLocale, 1)
	}
	if body.SendBack && (before == nil || strings.TrimSpace(before.Text) == "") {
		return nil, 0, errEditorCatSendBackUntranslated()
	}
	var id, text, status string
	err = tx.QueryRow(r.Context(), `
        update project_translations
        set status=$5, reviewed_at=$6, reviewed_by_user_id=$7, updated_at=now()
        where organization_id=$1 and project_id=$2 and translation_key_id=$3 and target_locale=$4
        returning id, text, status`,
		actor.OrganizationID, project.ID, keyID, Trim(body.TargetLocale), body.Status, reviewedAt, reviewedBy,
	).Scan(&id, &text, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, Failure(400, "translation_key_not_found", "Translation key not found")
	}
	if err != nil {
		return nil, 0, err
	}
	qaPolicy, err := LoadQaPolicy(r.Context(), tx, actor.OrganizationID, project.ID)
	if err != nil {
		return nil, 0, err
	}
	validation, err := loadEditorCatValidationInput(r.Context(), tx, actor.OrganizationID, project.ID, keyID, Trim(body.SourcePath), text, Trim(body.TargetLocale))
	if err != nil {
		return nil, 0, err
	}
	// Approving needs the text to pass the must-fix checks, whoever saved it.
	if status == "approved" {
		waiting, err := sourcereview.Awaiting(r.Context(), tx, project.ID, []string{keyID})
		if err != nil {
			return nil, 0, err
		}
		if waiting[CanonicalID(keyID)] {
			return nil, 0, Failure(409, sourcereview.PendingCode, sourcereview.PendingMessage)
		}
		if strings.TrimSpace(text) == "" {
			return nil, 0, errEditorCatEmptyApproval()
		}
		if err = RejectMustFix(qaPolicy, validation); err != nil {
			return nil, 0, err
		}
		if err = RejectMissingPluralForms(validation); err != nil {
			return nil, 0, err
		}
	}
	if _, err = RecordRevision(r.Context(), tx, actor.OrganizationID, RevisionWrite{
		TranslationID: id,
		Before:        before,
		AfterText:     text,
		AfterStatus:   status,
		ActorUserID:   actor.UserID,
		QaCheck: EncodeRevisionQaCheck(RunQaCheck(QaCheckInput{
			Validation: validation,
			Policy:     qaPolicy,
			Trigger:    "editor_status",
		})),
	}); err != nil {
		return nil, 0, err
	}
	if status == "approved" {
		projectmemory.WriteApprovedTranslationsBestEffort(r.Context(), tx, actor.OrganizationID, project.ID, []string{id})
	}
	// A string sent back goes to its translator, and their done task that holds it opens again
	// so they can fix it, in the same transaction (editor-cat-send-back.go).
	var sentBack SentBackOutcome
	if body.SendBack {
		sentBack, err = returnSentBackString(r.Context(), tx, actor, project.ID, id, keyID, Trim(body.TargetLocale))
		if err != nil {
			return nil, 0, err
		}
	}
	if err = tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	sourcePath := Trim(body.SourcePath)
	targetLocale := Trim(body.TargetLocale)
	if sentBack.Reopened != nil {
		api.recordSentBackTaskReopened(r.Context(), actor, project.ID, keyID, targetLocale, *sentBack.Reopened)
	}
	if status == "approved" {
		api.RecordSegmentActivity(r, actor, project, SegmentActivity{
			EventType:    "string_segment_approved",
			SegmentID:    keyID,
			SourcePath:   sourcePath,
			TargetLocale: targetLocale,
		})
	} else {
		extra := map[string]any{"nextStatus": status}
		if body.SendBack {
			extra["sentBack"] = true
		}
		api.RecordSegmentActivity(r, actor, project, SegmentActivity{
			EventType:    "string_segment_status_changed",
			SegmentID:    keyID,
			SourcePath:   sourcePath,
			TargetLocale: targetLocale,
			extra:        extra,
		})
	}
	servicelog.Note(r, "target_locale", targetLocale, "translation_status", status)
	result := map[string]any{"translation": Translation{
		Text:                  text,
		ExternalTranslationID: &id,
		IsApproved:            status == "approved",
		Status:                status,
	}}
	if body.SendBack {
		result[SentBackOutcomeField] = sentBack
	}
	return result, 200, nil
}

type CommentInput struct {
	SourcePath       string  `json:"sourcePath"`
	TargetLocale     string  `json:"targetLocale"`
	ExternalStringID string  `json:"externalStringId"`
	Text             string  `json:"text"`
	Type             *string `json:"type"`
	// Reply to this root comment's thread.
	ParentCommentID  *string  `json:"parentCommentId"`
	MentionedUserIDs []string `json:"mentionedUserIds"`
	CommentID        string   `json:"-"`
	// SentBack marks the reason of a send back, which has a notification of its own.
	SentBack bool `json:"-"`
}

func (api *Editor) ApplyComment(r *http.Request, actor Actor, project Project, body CommentInput) (any, int, error) {
	if body.Type != nil && *body.Type == "issue" {
		return nil, 0, Failure(400, "native_cat_issue_unsupported", "Native CAT issues are tracked in Issues.")
	}
	if !actor.CanEditLocale(Trim(body.TargetLocale)) {
		return nil, 0, Failure(403, "forbidden", "Insufficient permissions")
	}
	text := Trim(body.Text)
	if text == "" || len(text) > 16384 {
		return nil, 0, Failure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	target, err := api.RequireCommentTarget(r, actor, project, Trim(body.SourcePath), body.ExternalStringID)
	if err != nil {
		return nil, 0, err
	}
	if err := api.rejectProtectedCommentTarget(r.Context(), project.ID, target); err != nil {
		return nil, 0, err
	}
	targetLocale := Trim(body.TargetLocale)
	parentID, err := api.requireCommentThreadRoot(r.Context(), actor, project, target, targetLocale, body.ParentCommentID)
	if err != nil {
		return nil, 0, err
	}
	mentionedUserIDs := NormalizeMentionIDs(body.MentionedUserIDs)
	mentionedJSON, err := json.Marshal(mentionedUserIDs)
	if err != nil {
		return nil, 0, err
	}
	if body.CommentID == "" {
		body.CommentID = uuid.NewString()
	}
	var comment Comment
	var created time.Time
	var locale string
	err = synctag.InTx(r.Context(), api.Pool, actor.syncTags(), func(tx pgx.Tx) error {
		if parentID != nil {
			// Someone who left the thread and writes in it again follows it again.
			if _, err := tx.Exec(r.Context(), `
                delete from project_translation_comment_followers
                where comment_id = $1 and user_id = $2 and not following`, *parentID, actor.UserID); err != nil {
				return err
			}
		}
		return tx.QueryRow(r.Context(), `
            insert into project_translation_comments (
                organization_id, project_id, translation_key_id, target_locale, type, status, text, author_user_id,
                parent_id, mentioned_user_ids, id, repository_source_file_id
            ) values ($1,$2,nullif($3,'')::uuid,$4,'comment',null,$5,$6,$7,$8::jsonb,$9,nullif($10,'')::uuid) on conflict (id) do nothing
            returning id, type, status, text, created_at, target_locale`,
			actor.OrganizationID, project.ID, target.KeyID, targetLocale, text, actor.UserID, parentID, string(mentionedJSON), body.CommentID, target.FileID,
		).Scan(&comment.ExternalCommentID, &comment.Type, &comment.Status, &comment.Text, &created, &locale)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, Failure(400, "invalid_comment_id", "Comment already exists")
	}
	if err != nil {
		return nil, 0, err
	}
	comment.AuthorUserID = &actor.UserID
	comment.ParentCommentID = parentID
	comment.CanResolve = actor.CanResolveComment(comment.Type, comment.AuthorUserID, parentID, locale)
	comment.MentionedUserIDs = mentionedUserIDs
	createdAt := FormatGlossaryTime(created)
	comment.CreatedAt = &createdAt
	comment.Locale = &locale
	var first, last, email *string
	_ = api.Pool.QueryRow(r.Context(), `select first_name, last_name, email from users where id=$1`, actor.UserID).Scan(&first, &last, &email)
	comment.Author = FormatAuthor(first, last, email)
	api.RecordSegmentActivity(r, actor, project, SegmentActivity{
		EventType:    "string_segment_commented",
		SegmentID:    target.SegmentID(),
		SourcePath:   Trim(body.SourcePath),
		TargetLocale: Trim(body.TargetLocale),
	})
	if body.SentBack {
		return map[string]any{"comment": comment}, 200, nil
	}
	mentionedGroups := MentionedGroups{}
	if !actor.IsVendor() {
		// Someone in a vendor team can't look up the workspace's people, so they can't call them all.
		mentionedGroups = GroupsMentionedIn(text)
	}
	api.notifyStringComment(r, stringCommentNotification{
		organizationID:   actor.OrganizationID,
		projectID:        project.ID,
		actorUserID:      actor.UserID,
		commentID:        comment.ExternalCommentID,
		threadRootID:     ThreadRootID(parentID, comment.ExternalCommentID),
		target:           target,
		sourcePath:       Trim(body.SourcePath),
		targetLocale:     targetLocale,
		text:             text,
		mentionedUserIDs: mentionedUserIDs,
		mentionedGroups:  mentionedGroups,
	})
	return map[string]any{"comment": comment}, 200, nil
}

func (api *Editor) RejectIfLocked(r *http.Request, actor Actor, project Project, targetLocale string, ids []string) error {
	ids = UniqueIDs(ids, MaxHiddenBatch)
	if targetLocale == "" || len(ids) == 0 {
		return nil
	}
	var count int
	err := api.Pool.QueryRow(r.Context(), `
        select count(*) from project_cat_segment_locks
        where organization_id=$1 and project_id=$2 and target_locale=$3 and external_string_id = any($4::text[])`,
		actor.OrganizationID, project.ID, targetLocale, ids).Scan(&count)
	if err != nil {
		return err
	}
	if count > 0 {
		return Failure(409, "cat_segment_locked", "This string is locked")
	}
	return nil
}

type SegmentActivity struct {
	EventType    string
	SegmentID    string
	SegmentIDs   []string
	SourcePath   string
	TargetLocale string
	ItemCount    int
	extra        map[string]any
}

func (api *Editor) RecordSegmentActivity(r *http.Request, actor Actor, project Project, activity SegmentActivity) {
	sourcePath := Trim(activity.SourcePath)
	fileName := FilenameFromSourcePath(sourcePath)
	payload := map[string]any{
		"fileName":   fileName,
		"name":       fileName,
		"projectId":  project.ID,
		"segmentId":  activity.SegmentID,
		"sourcePath": sourcePath,
	}
	if locale := Trim(activity.TargetLocale); locale != "" {
		payload["targetLocale"] = locale
	}
	if activity.ItemCount > 1 {
		payload["itemCount"] = activity.ItemCount
	}
	if len(activity.SegmentIDs) > 1 {
		payload["segmentIds"] = activity.SegmentIDs
	}
	for key, value := range activity.extra {
		payload[key] = value
	}
	if groupID, err := QueryGroupID(r.Context(), api.Pool, actor.OrganizationID, project.ID, activity.SegmentID); err == nil && groupID != "" {
		payload["groupId"] = groupID
	} else if err != nil && !errors.Is(err, pgx.ErrNoRows) { // A whole file is in no group.
		slog.ErrorContext(r.Context(), "editor_cat_activity_group_id_failed", "event_type", activity.EventType)
	}
	encoded, err := json.Marshal(payload)
	if err != nil {
		slog.ErrorContext(r.Context(), "editor_cat_activity_encode_failed", "event_type", activity.EventType)
		return
	}
	_, err = api.Pool.Exec(r.Context(), `
        insert into organization_activity_events (
            organization_id, actor_kind, actor_user_id, event_type, target_kind, target_id, payload
        ) values ($1,'user',$2,$3,'string_segment',$4,$5::jsonb)`,
		actor.OrganizationID, actor.UserID, activity.EventType, activity.SegmentID, encoded,
	)
	if err != nil {
		slog.ErrorContext(r.Context(), "editor_cat_activity_insert_failed", "event_type", activity.EventType)
	}
}

func UniqueIDs(values []string, max int) []string {
	seen := map[string]bool{}
	ids := make([]string, 0, len(values))
	for _, value := range values {
		id := CanonicalID(value)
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

func (api *Editor) RejectProtectedKey(ctx context.Context, projectID, keyID string) error {
	return RejectProtectedKeys(ctx, api.Pool, projectID, []string{keyID})
}

// RejectProtectedKeys refuses a write to strings on a protected branch. Inside a transaction,
// pass the transaction as db: a query on the pool would need a second connection, and enough
// saves at once then wait for each other until they time out.
func RejectProtectedKeys(ctx context.Context, db DB, projectID string, keyIDs []string) error {
	if len(keyIDs) == 0 {
		return nil
	}
	var protected bool
	err := db.QueryRow(ctx, `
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
	return Failure(http.StatusConflict, "protected_branch", "This branch is protected.")
}

type ManualTranslationWrite struct {
	OrganizationID, ProjectID, KeyID, TargetLocale string
	Text, Status                                   string
	ReviewedBy                                     *string
	ReviewedAt                                     *time.Time
	// SourcePath is returned when the key has no source file.
	SourcePath string
	// Before is the locked row the write replaces, or nil when there is none.
	Before *TranslationSnapshot
}

type manualTranslationRow struct {
	ID, Text, Status, SourcePath string
	Version                      int64
}

// WriteManualTranslation writes a person's translation of a key, creating the row
// when the key has none in the locale. The caller holds the row lock from
// LockTranslation and records the revision.
func WriteManualTranslation(ctx context.Context, tx pgx.Tx, write ManualTranslationWrite) (manualTranslationRow, error) {
	var row manualTranslationRow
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
		write.OrganizationID, write.ProjectID, write.KeyID, write.TargetLocale, write.Text, write.Status,
		write.ReviewedBy, write.ReviewedAt, write.SourcePath,
		translationorigin.Next(write.Before.originPrevious(), translationorigin.WriterPerson, write.Text),
	).Scan(&row.ID, &row.Text, &row.Status, &row.Version, &row.SourcePath)
	return row, err
}

type saveDecision int

const (
	saveWrite saveDecision = iota
	// saveUnchanged: the text is what the row already holds and the save does not
	// approve, so nothing is written and the status stays.
	saveUnchanged
	// saveApprovedRefused: the row is approved and the actor cannot approve in the
	// locale, so new text would replace reviewed text. Approved text stays live.
	saveApprovedRefused
)

// saveOverExisting decides how an editor save treats the translation it lands on.
func saveOverExisting(before *TranslationSnapshot, text string, approving, canApprove bool) saveDecision {
	if before == nil {
		return saveWrite
	}
	if before.Text == text && !approving {
		return saveUnchanged
	}
	if before.Status == "approved" && !canApprove {
		return saveApprovedRefused
	}
	return saveWrite
}

func translationFromSnapshot(before *TranslationSnapshot) Translation {
	id := before.ID
	translation := Translation{
		Text:                  before.Text,
		ExternalTranslationID: &id,
		IsApproved:            before.Status == "approved",
		Status:                before.Status,
	}
	translation.SetVersion(before.version)
	return translation
}

func (a Actor) syncTags() synctag.Tags {
	return synctag.UserOrSystem(a.UserID).WithOperation(a.MutationID)
}
