package main

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// Alternatives: other translations people keep next to a string in one language, to compare them
// before one is picked. Only the translation itself is ever delivered, searched, checked or
// approved. Picking an alternative puts its text in the editor, and the normal save or approval
// writes it, so an alternative needs no status, version or history of its own.

const (
	// editorCatMaxAlternatives is per string and language. More could not be compared at a glance.
	editorCatMaxAlternatives = 20
	// editorCatAlternativeMaxBytes matches the limit on a translation.
	editorCatAlternativeMaxBytes = 100_000
)

type editorCatAlternativeView struct {
	ID        string               `json:"id"`
	Text      string               `json:"text"`
	Author    activityLogActorView `json:"author"`
	CreatedAt string               `json:"createdAt"`
	// CanDelete is whether the person asking may remove it: their own, or any in a language they
	// approve.
	CanDelete bool `json:"canDelete"`
}

const editorCatAlternativeColumns = `a.id, a.text, a.created_at, a.created_by_user_id, u.first_name, u.last_name, u.email`

func scanEditorCatAlternative(row pgx.Row, actor editorCatActor, targetLocale string) (editorCatAlternativeView, error) {
	var view editorCatAlternativeView
	var createdAt time.Time
	var userID, firstName, lastName, email *string
	if err := row.Scan(&view.ID, &view.Text, &createdAt, &userID, &firstName, &lastName, &email); err != nil {
		return view, err
	}
	view.CreatedAt = formatActivityLogTime(createdAt)
	view.Author = activityLogActorViewFromRow("user", userID, nil, firstName, lastName, email, nil)
	view.CanDelete = canDeleteEditorCatAlternative(actor, userID, targetLocale)
	return view, nil
}

func canDeleteEditorCatAlternative(actor editorCatActor, authorUserID *string, targetLocale string) bool {
	if !actor.CanEditLocale(targetLocale) {
		return false
	}
	return actor.CanApproveLocale(targetLocale) || (authorUserID != nil && *authorUserID == actor.UserID)
}

// listAlternatives handles GET .../segments/{externalStringId}/alternatives, oldest first.
func (api *editorCatAPI) listAlternatives(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	keyID, targetLocale, err := api.alternativeTargetFromQuery(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.Pool.Query(r.Context(), `
        select `+editorCatAlternativeColumns+`
        from project_translation_alternatives a
        left join users u on u.id = a.created_by_user_id
        where a.organization_id=$1 and a.project_id=$2 and a.translation_key_id=$3 and a.target_locale=$4
        order by a.created_at, a.id`,
		actor.OrganizationID, project.ID, keyID, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	alternatives := make([]editorCatAlternativeView, 0)
	for rows.Next() {
		view, err := scanEditorCatAlternative(rows, actor, targetLocale)
		if err != nil {
			return nil, 0, err
		}
		alternatives = append(alternatives, view)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"alternatives": alternatives}, 200, nil
}

// addAlternative handles POST .../segments/{externalStringId}/alternatives. Keeping a text that is
// already kept returns the one there is.
func (api *editorCatAPI) addAlternative(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath   string `json:"sourcePath"`
		TargetLocale string `json:"targetLocale"`
		Text         string `json:"text"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	sourcePath := trimEditorCat(body.SourcePath)
	targetLocale := trimEditorCat(body.TargetLocale)
	// The text is kept as typed: spaces at its ends can matter, as in a translation.
	if sourcePath == "" || targetLocale == "" || strings.TrimSpace(body.Text) == "" || len(body.Text) > editorCatAlternativeMaxBytes {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if !actor.CanEditLocale(targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, sourcePath, trimEditorCat(r.PathValue("externalStringId")))
	if err != nil {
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
	// The key lock makes the count and the check for the same text hold until commit.
	if err := lockEditorCatKeys(r.Context(), tx, actor, project, []string{keyID}); err != nil {
		return nil, 0, err
	}
	if err := requireTranslatorTaskKeys(r.Context(), tx, actor, project.ID, targetLocale, []string{keyID}); err != nil {
		return nil, 0, err
	}
	locked, err := editorCatLockedKeyIDs(r, tx, actor, project, targetLocale, []string{keyID})
	if err != nil {
		return nil, 0, err
	}
	if locked[canonicalEditorCatID(keyID)] {
		return nil, 0, editorCatFailure(409, "cat_segment_locked", "This string is locked")
	}
	var count int
	var id *string
	if err := tx.QueryRow(r.Context(), `
        select count(*), (min(id::text) filter (where text=$3))
        from project_translation_alternatives
        where translation_key_id=$1 and target_locale=$2`,
		keyID, targetLocale, body.Text).Scan(&count, &id); err != nil {
		return nil, 0, err
	}
	if id == nil {
		if count >= editorCatMaxAlternatives {
			return nil, 0, editorCatFailure(409, "too_many_alternatives", "This string has too many alternatives. Delete one first")
		}
		if err := tx.QueryRow(r.Context(), `
            insert into project_translation_alternatives (
                organization_id, project_id, translation_key_id, target_locale, text, created_by_user_id
            ) values ($1,$2,$3,$4,$5,$6)
            returning id`,
			actor.OrganizationID, project.ID, keyID, targetLocale, body.Text, actor.UserID).Scan(&id); err != nil {
			return nil, 0, err
		}
	}
	view, err := scanEditorCatAlternative(tx.QueryRow(r.Context(), `
        select `+editorCatAlternativeColumns+`
        from project_translation_alternatives a
        left join users u on u.id = a.created_by_user_id
        where a.id=$1`, *id), actor, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	noteRequest(r, "target_locale", targetLocale)
	return map[string]any{"alternative": view}, 200, nil
}

// deleteAlternative handles DELETE .../segments/{externalStringId}/alternatives/{alternativeId}.
func (api *editorCatAPI) deleteAlternative(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	keyID, targetLocale, err := api.alternativeTargetFromQuery(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	notFound := editorCatFailure(404, "cat_alternative_not_found", "Alternative not found")
	alternativeID, err := parseEditorCatUUID(r.PathValue("alternativeId"))
	if err != nil {
		return nil, 0, notFound
	}
	var authorUserID *string
	err = api.Pool.QueryRow(r.Context(), `
        select created_by_user_id from project_translation_alternatives
        where id=$1 and organization_id=$2 and project_id=$3 and translation_key_id=$4 and target_locale=$5`,
		alternativeID, actor.OrganizationID, project.ID, keyID, targetLocale).Scan(&authorUserID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, notFound
	}
	if err != nil {
		return nil, 0, err
	}
	if !canDeleteEditorCatAlternative(actor, authorUserID, targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if _, err := api.Pool.Exec(r.Context(), `delete from project_translation_alternatives where id=$1 and organization_id=$2`,
		alternativeID, actor.OrganizationID); err != nil {
		return nil, 0, err
	}
	return map[string]any{"deleted": true}, 200, nil
}

// alternativeTargetFromQuery reads the string and language a request without a body names.
func (api *editorCatAPI) alternativeTargetFromQuery(r *http.Request, actor editorCatActor, project editorCatProject) (string, string, error) {
	query := r.URL.Query()
	sourcePath, err := requireEditorCatQuery(query, "sourcePath", 2048)
	if err != nil {
		return "", "", err
	}
	targetLocale, err := requireEditorCatQuery(query, "targetLocale", 64)
	if err != nil {
		return "", "", err
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, sourcePath, trimEditorCat(r.PathValue("externalStringId")))
	return keyID, targetLocale, err
}
