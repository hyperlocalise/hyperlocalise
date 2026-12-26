package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"

	"github.com/jackc/pgx/v5"
)

type notificationPreferencesBody struct {
	EmailEnabled *bool   `json:"emailEnabled"`
	EmailFormat  *string `json:"emailFormat"`
	// Whether to hear about tasks the person can claim (job_available). Kept when left out.
	AvailableTasks *bool `json:"availableTasks"`
	// The groups turned off in the Inbox, in email and in Slack. Kept when left out: older clients don't know them.
	InboxOff *[]string `json:"inboxOff"`
	EmailOff *[]string `json:"emailOff"`
	SlackOff *[]string `json:"slackOff"`
}

func invalidNotificationPreferencesPayload() error {
	return notificationsFailure(400, "invalid_notification_preferences_payload", "Invalid notification preferences payload")
}

func readNotificationPreferencesBody(r *http.Request, dest *notificationPreferencesBody) error {
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(dest); err != nil {
		return invalidNotificationPreferencesPayload()
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return invalidNotificationPreferencesPayload()
	}
	return nil
}

// defaultSlackOff keeps Slack to tasks, mentions and a workspace in trouble until someone chooses
// more. It is the default of the slack_off column too (DEFAULT_SLACK_OFF in the web app).
var defaultSlackOff = []string{"claimable", "glossaries", "projects", "qa", "queries"}

func defaultNotificationPreferences() map[string]any {
	return map[string]any{"emailEnabled": false, "emailFormat": "digest", "availableTasks": true}
}

// workspaceNotificationPreferences is what a person chose for themselves, and for the projects of
// one workspace.
func (api *notificationsAPI) workspaceNotificationPreferences(ctx context.Context, actor notificationsActor) (map[string]any, error) {
	preferences := defaultNotificationPreferences()
	inboxOff, emailOff, slackOff := []string{}, []string{}, slices.Clone(defaultSlackOff)
	var emailEnabled, availableTasks bool
	var emailFormat string
	err := api.pool.QueryRow(ctx, `
        select email_enabled, email_format, available_tasks_enabled, inbox_off, email_off, slack_off
        from user_notification_preferences where user_id = $1`,
		actor.userID,
	).Scan(&emailEnabled, &emailFormat, &availableTasks, &inboxOff, &emailOff, &slackOff)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if err == nil {
		preferences = map[string]any{
			"emailEnabled": emailEnabled, "emailFormat": emailFormat, "availableTasks": availableTasks,
		}
		if !availableTasks {
			// Nobody is told of tasks to claim while this is off, whatever the groups say.
			inboxOff, _ = cleanNotificationGroups(append(inboxOff, claimableNotificationGroup))
			emailOff, _ = cleanNotificationGroups(append(emailOff, claimableNotificationGroup))
			slackOff, _ = cleanNotificationGroups(append(slackOff, claimableNotificationGroup))
		}
	}
	preferences["inboxOff"], preferences["emailOff"], preferences["slackOff"] = inboxOff, emailOff, slackOff

	rows, err := api.pool.Query(ctx, `
        select nl.project_id, nl.level
        from user_project_notification_levels nl
        join projects p on p.id = nl.project_id
        where nl.user_id = $1 and p.organization_id = $2`, actor.userID, actor.organizationID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	levels := map[string]string{}
	for rows.Next() {
		var projectID, level string
		if err := rows.Scan(&projectID, &level); err != nil {
			return nil, err
		}
		levels[projectID] = level
	}
	preferences["projectLevels"] = levels
	return preferences, rows.Err()
}

func (api *notificationsAPI) getPreferencesHandler(r *http.Request, actor notificationsActor) (any, int, error) {
	preferences, err := api.workspaceNotificationPreferences(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"preferences": preferences}, 200, nil
}

func (api *notificationsAPI) putPreferencesHandler(r *http.Request, actor notificationsActor) (any, int, error) {
	var body notificationPreferencesBody
	if err := readNotificationPreferencesBody(r, &body); err != nil {
		return nil, 0, err
	}
	if body.EmailEnabled == nil || body.EmailFormat == nil {
		return nil, 0, invalidNotificationPreferencesPayload()
	}
	switch *body.EmailFormat {
	case "digest", "immediate", "daily":
	default:
		return nil, 0, invalidNotificationPreferencesPayload()
	}
	for _, groups := range []*[]string{body.InboxOff, body.EmailOff, body.SlackOff} {
		if groups == nil {
			continue
		}
		cleaned, ok := cleanNotificationGroups(*groups)
		if !ok {
			return nil, 0, invalidNotificationPreferencesPayload()
		}
		*groups = cleaned
	}
	availableTasks := body.AvailableTasks
	if body.InboxOff != nil && body.EmailOff != nil {
		// Off everywhere is the same as the single setting of older clients.
		on := !slices.Contains(*body.InboxOff, claimableNotificationGroup) ||
			!slices.Contains(*body.EmailOff, claimableNotificationGroup) ||
			(body.SlackOff != nil && !slices.Contains(*body.SlackOff, claimableNotificationGroup))
		availableTasks = &on
	}

	if _, err := api.pool.Exec(r.Context(), `
        insert into user_notification_preferences as np
            (user_id, email_enabled, email_format, available_tasks_enabled, inbox_off, email_off, slack_off, updated_at)
        values ($1, $2, $3, coalesce($4, true), coalesce($5::text[], '{}'), coalesce($6::text[], '{}'), coalesce($8::text[], $9::text[]), now())
        on conflict (user_id) do update set
            email_enabled = excluded.email_enabled,
            email_format = excluded.email_format,
            available_tasks_enabled = coalesce($4, np.available_tasks_enabled),
            -- An older client that turns tasks to claim on again means everywhere.
            inbox_off = coalesce($5::text[], case when $4 then array_remove(np.inbox_off, $7) else np.inbox_off end),
            email_off = coalesce($6::text[], case when $4 then array_remove(np.email_off, $7) else np.email_off end),
            slack_off = coalesce($8::text[], np.slack_off),
            updated_at = excluded.updated_at`,
		actor.userID, *body.EmailEnabled, *body.EmailFormat, availableTasks, body.InboxOff, body.EmailOff,
		claimableNotificationGroup, body.SlackOff, defaultSlackOff,
	); err != nil {
		return nil, 0, err
	}
	return api.getPreferencesHandler(r, actor)
}

// putProjectLevelHandler sets how much the person hears of one project: all, mentions or muted.
func (api *notificationsAPI) putProjectLevelHandler(r *http.Request, actor notificationsActor) (any, int, error) {
	var body struct {
		Level string `json:"level"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		return nil, 0, invalidNotificationPreferencesPayload()
	}
	switch body.Level {
	case "all", "mentions", "muted":
	default:
		return nil, 0, invalidNotificationPreferencesPayload()
	}
	projectID := r.PathValue("projectId")
	var readable bool
	if err := api.pool.QueryRow(r.Context(), `
        select exists (select 1 from projects p where p.id = $4 and p.organization_id = $1 and `+formatProjectReadAccessSQL(3, 2, 1)+`)`,
		actor.organizationID, actor.userID, actor.canReadAllTeams(), projectID,
	).Scan(&readable); err != nil {
		return nil, 0, err
	}
	if !readable {
		return nil, 0, notificationsFailure(404, "project_not_found", "Project not found")
	}
	query, args := `delete from user_project_notification_levels where user_id = $1 and project_id = $2`,
		[]any{actor.userID, projectID}
	if body.Level != "all" {
		query = `
        insert into user_project_notification_levels (user_id, project_id, level) values ($1, $2, $3)
        on conflict (user_id, project_id) do update set level = excluded.level, updated_at = now()`
		args = append(args, body.Level)
	}
	if _, err := api.pool.Exec(r.Context(), query, args...); err != nil {
		return nil, 0, err
	}
	return api.getPreferencesHandler(r, actor)
}
