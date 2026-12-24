package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Saved views: a list's filters, search and sort that someone saved under a name. A view belongs to
// the person who saved it, so every query here is limited to the actor. The state belongs to the
// list: go-svc stores it without reading it, and a new list or filter needs no change here.
const (
	savedViewCapability     = "workspace:read"
	savedViewInvalidPayload = "invalid_saved_view_payload"
	savedViewNameMaxLength  = 60
	savedViewStateMaxBytes  = 16 << 10
	savedViewMaxPerList     = 50

	savedViewDescriptionMaxLength = 200
)

var savedViewListPattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

const savedViewListMaxLength = 64

func (api *settingsAPI) registerSavedViews(route func(string, string, settingsHandler)) {
	path := orgRoutePrefix + "/saved-views"
	route("GET "+path, savedViewCapability, api.listSavedViews)
	route("POST "+path, savedViewCapability, api.createSavedView)
	route("PATCH "+path+"/{viewId}", savedViewCapability, api.updateSavedView)
	route("DELETE "+path+"/{viewId}", savedViewCapability, api.deleteSavedView)
}

type savedViewRecord struct {
	ID          string          `json:"id"`
	List        string          `json:"list"`
	ProjectID   *string         `json:"projectId"`
	Name        string          `json:"name"`
	Description string          `json:"description"`
	Icon        *projectIcon    `json:"icon"`
	State       json.RawMessage `json:"state"`
	CreatedAt   string          `json:"createdAt"`
	UpdatedAt   string          `json:"updatedAt"`
}

type savedViewCreateBody struct {
	List        string          `json:"list"`
	ProjectID   *string         `json:"projectId"`
	Name        string          `json:"name"`
	Description string          `json:"description"`
	Icon        json.RawMessage `json:"icon"`
	State       json.RawMessage `json:"state"`
}

type savedViewUpdateBody struct {
	Name        *string         `json:"name"`
	Description *string         `json:"description"`
	Icon        json.RawMessage `json:"icon"` // null takes the icon off
	State       json.RawMessage `json:"state"`
}

const savedViewColumns = `id::text, list, project_id, name, description, icon, state, created_at, updated_at`

func scanSavedView(row pgx.Row) (savedViewRecord, error) {
	var record savedViewRecord
	var icon, state []byte
	var createdAt, updatedAt time.Time
	if err := row.Scan(&record.ID, &record.List, &record.ProjectID, &record.Name,
		&record.Description, &icon, &state, &createdAt, &updatedAt); err != nil {
		return record, err
	}
	if len(icon) > 0 {
		record.Icon, _ = decodeProjectIcon(icon)
	}
	record.State = json.RawMessage(state)
	record.CreatedAt = formatTeamTime(createdAt)
	record.UpdatedAt = formatTeamTime(updatedAt)
	return record, nil
}

func savedViewPayloadError(message string) error {
	return settingsBadRequest(savedViewInvalidPayload, message)
}

func savedViewNotFound() error {
	return settingsFailure(http.StatusNotFound, "saved_view_not_found", "Saved view not found.")
}

func savedViewNameTaken() error {
	return settingsFailure(http.StatusConflict, "saved_view_name_taken", "Another view of this list has this name.")
}

func parseSavedViewList(raw string) (string, error) {
	if len(raw) > savedViewListMaxLength || !savedViewListPattern.MatchString(raw) {
		return "", savedViewPayloadError("list must be lowercase words joined by hyphens")
	}
	return raw, nil
}

func parseSavedViewName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if name == "" || utf8.RuneCountInString(name) > savedViewNameMaxLength || strings.ContainsRune(name, 0) {
		return "", savedViewPayloadError("name must be 1 to 60 characters")
	}
	return name, nil
}

func parseSavedViewDescription(raw string) (string, error) {
	description := strings.TrimSpace(raw)
	if utf8.RuneCountInString(description) > savedViewDescriptionMaxLength || strings.ContainsRune(description, 0) {
		return "", savedViewPayloadError("description must be at most 200 characters")
	}
	return description, nil
}

// parseSavedViewIcon returns the icon as JSON, or nil for a view without one.
func parseSavedViewIcon(raw json.RawMessage) (*string, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	icon, ok := decodeProjectIcon(raw)
	if !ok {
		return nil, savedViewPayloadError("icon is not a valid icon")
	}
	if icon == nil {
		return nil, nil
	}
	encoded, err := json.Marshal(icon)
	if err != nil {
		return nil, err
	}
	text := string(encoded)
	return &text, nil
}

func parseSavedViewState(raw json.RawMessage) (string, error) {
	var compact bytes.Buffer
	var object map[string]json.RawMessage
	if len(raw) == 0 || json.Unmarshal(raw, &object) != nil || object == nil || json.Compact(&compact, raw) != nil {
		return "", savedViewPayloadError("state must be an object")
	}
	if compact.Len() > savedViewStateMaxBytes {
		return "", savedViewPayloadError("state is too large")
	}
	// PostgreSQL's jsonb can't hold this character.
	if strings.Contains(compact.String(), `\u0000`) {
		return "", savedViewPayloadError("state holds a character that can't be saved")
	}
	return compact.String(), nil
}

func savedViewPathID(r *http.Request) (string, error) {
	id, err := uuid.Parse(r.PathValue("viewId"))
	if err != nil {
		return "", savedViewNotFound()
	}
	return id.String(), nil
}

// listSavedViews returns the actor's views of one list, oldest first. With projectId it returns the
// views saved for that project, and without it the ones that aren't tied to a project.
func (api *settingsAPI) listSavedViews(r *http.Request, actor organizationActor) (any, int, error) {
	list, err := parseSavedViewList(r.URL.Query().Get("list"))
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `select `+savedViewColumns+` from saved_views
		where organization_id = $1 and user_id = $2 and list = $3 and coalesce(project_id, '') = $4
		order by created_at, id`,
		actor.OrganizationID, actor.UserID, list, r.URL.Query().Get("projectId"))
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	views := make([]savedViewRecord, 0)
	for rows.Next() {
		view, scanErr := scanSavedView(rows)
		if scanErr != nil {
			return nil, 0, scanErr
		}
		views = append(views, view)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"savedViews": views}, http.StatusOK, nil
}

func (api *settingsAPI) createSavedView(r *http.Request, actor organizationActor) (any, int, error) {
	var body savedViewCreateBody
	if err := decodeSettingsBody(r, &body, savedViewInvalidPayload); err != nil {
		return nil, 0, err
	}
	list, err := parseSavedViewList(body.List)
	if err != nil {
		return nil, 0, err
	}
	name, err := parseSavedViewName(body.Name)
	if err != nil {
		return nil, 0, err
	}
	description, err := parseSavedViewDescription(body.Description)
	if err != nil {
		return nil, 0, err
	}
	icon, err := parseSavedViewIcon(body.Icon)
	if err != nil {
		return nil, 0, err
	}
	state, err := parseSavedViewState(body.State)
	if err != nil {
		return nil, 0, err
	}
	projectID := ""
	if body.ProjectID != nil {
		projectID = *body.ProjectID
		var exists bool
		if err := api.pool.QueryRow(r.Context(), `select exists (select 1 from projects where id = $1 and organization_id = $2)`,
			projectID, actor.OrganizationID).Scan(&exists); err != nil {
			return nil, 0, err
		}
		if !exists {
			return nil, 0, settingsFailure(http.StatusNotFound, "project_not_found", "Project not found.")
		}
	}
	// The count only stops a list from growing without end, so two saves at once may pass it by one.
	view, err := scanSavedView(api.pool.QueryRow(r.Context(), `insert into saved_views
		(organization_id, user_id, list, project_id, name, description, icon, state)
		select $1, $2, $3, nullif($4, ''), $5, $6, $7::jsonb, $8::jsonb
		where (select count(*) from saved_views
			where organization_id = $1 and user_id = $2 and list = $3 and coalesce(project_id, '') = $4) < $9
		returning `+savedViewColumns,
		actor.OrganizationID, actor.UserID, list, projectID, name, description, icon, state, savedViewMaxPerList))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, settingsFailure(http.StatusConflict, "saved_view_limit_reached", "This list has the most views it can hold.")
	}
	if isUniqueViolation(err) {
		return nil, 0, savedViewNameTaken()
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"savedView": view}, http.StatusCreated, nil
}

// updateSavedView changes a view: its name, description, icon or filters. What the body leaves out
// stays.
func (api *settingsAPI) updateSavedView(r *http.Request, actor organizationActor) (any, int, error) {
	viewID, err := savedViewPathID(r)
	if err != nil {
		return nil, 0, err
	}
	var body savedViewUpdateBody
	if err := decodeSettingsBody(r, &body, savedViewInvalidPayload); err != nil {
		return nil, 0, err
	}
	var name, description, icon, state *string
	if body.Name != nil {
		value, parseErr := parseSavedViewName(*body.Name)
		if parseErr != nil {
			return nil, 0, parseErr
		}
		name = &value
	}
	if body.Description != nil {
		value, parseErr := parseSavedViewDescription(*body.Description)
		if parseErr != nil {
			return nil, 0, parseErr
		}
		description = &value
	}
	changesIcon := len(body.Icon) > 0
	if icon, err = parseSavedViewIcon(body.Icon); err != nil {
		return nil, 0, err
	}
	if len(body.State) > 0 {
		value, parseErr := parseSavedViewState(body.State)
		if parseErr != nil {
			return nil, 0, parseErr
		}
		state = &value
	}
	if name == nil && description == nil && !changesIcon && state == nil {
		return nil, 0, savedViewPayloadError("send what to change: name, description, icon or state")
	}
	view, err := scanSavedView(api.pool.QueryRow(r.Context(), `update saved_views set
		name = coalesce($4, name),
		description = coalesce($5, description),
		icon = case when $6 then $7::jsonb else icon end,
		state = coalesce($8::jsonb, state),
		updated_at = now()
		where organization_id = $1 and user_id = $2 and id = $3
		returning `+savedViewColumns,
		actor.OrganizationID, actor.UserID, viewID, name, description, changesIcon, icon, state))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, savedViewNotFound()
	}
	if isUniqueViolation(err) {
		return nil, 0, savedViewNameTaken()
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"savedView": view}, http.StatusOK, nil
}

func (api *settingsAPI) deleteSavedView(r *http.Request, actor organizationActor) (any, int, error) {
	viewID, err := savedViewPathID(r)
	if err != nil {
		return nil, 0, err
	}
	tag, err := api.pool.Exec(r.Context(), `delete from saved_views
		where organization_id = $1 and user_id = $2 and id = $3`,
		actor.OrganizationID, actor.UserID, viewID)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() == 0 {
		return nil, 0, savedViewNotFound()
	}
	return nil, http.StatusNoContent, nil
}
