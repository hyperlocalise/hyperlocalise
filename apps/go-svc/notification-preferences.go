package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/jackc/pgx/v5"
)

type notificationPreferencesBody struct {
	EmailEnabled *bool   `json:"emailEnabled"`
	EmailFormat  *string `json:"emailFormat"`
	// Optional so older clients that only send the two fields above keep the stored value.
	DirectEmailEnabled *bool `json:"directEmailEnabled"`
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

// validNotificationPreferencesBody reports whether a PUT/PATCH body carries the required fields.
func validNotificationPreferencesBody(body notificationPreferencesBody) bool {
	if body.EmailEnabled == nil || body.EmailFormat == nil {
		return false
	}
	switch *body.EmailFormat {
	case "digest", "immediate":
		return true
	default:
		return false
	}
}

// defaultNotificationPreferences matches the column defaults: activity email off, but mentions
// and assignments emailed straight away.
func defaultNotificationPreferences() map[string]any {
	return map[string]any{"emailEnabled": false, "emailFormat": "digest", "directEmailEnabled": true}
}

func notificationPreferencesMap(emailEnabled bool, emailFormat string, directEmailEnabled bool) map[string]any {
	return map[string]any{
		"emailEnabled":       emailEnabled,
		"emailFormat":        emailFormat,
		"directEmailEnabled": directEmailEnabled,
	}
}

func loadNotificationPreferences(ctx context.Context, db dictionaryDB, userID string) (map[string]any, error) {
	var emailEnabled, directEmailEnabled bool
	var emailFormat string
	err := db.QueryRow(ctx, `
        select email_enabled, email_format, direct_email_enabled
        from user_notification_preferences where user_id = $1`,
		userID,
	).Scan(&emailEnabled, &emailFormat, &directEmailEnabled)
	if errors.Is(err, pgx.ErrNoRows) {
		return defaultNotificationPreferences(), nil
	}
	if err != nil {
		return nil, err
	}
	return notificationPreferencesMap(emailEnabled, emailFormat, directEmailEnabled), nil
}

// saveNotificationPreferences upserts a validated body. A missing directEmailEnabled keeps the
// stored value, or the column default for a new row.
func saveNotificationPreferences(ctx context.Context, db dictionaryDB, userID string, body notificationPreferencesBody) (map[string]any, error) {
	var emailEnabled, directEmailEnabled bool
	var emailFormat string
	err := db.QueryRow(ctx, `
        insert into user_notification_preferences (user_id, email_enabled, email_format, direct_email_enabled, updated_at)
        values ($1, $2, $3, coalesce($4::boolean, true), now())
        on conflict (user_id) do update set
            email_enabled = excluded.email_enabled,
            email_format = excluded.email_format,
            direct_email_enabled = coalesce($4::boolean, user_notification_preferences.direct_email_enabled),
            updated_at = excluded.updated_at
        returning email_enabled, email_format, direct_email_enabled`,
		userID, *body.EmailEnabled, *body.EmailFormat, body.DirectEmailEnabled,
	).Scan(&emailEnabled, &emailFormat, &directEmailEnabled)
	if err != nil {
		return nil, err
	}
	return notificationPreferencesMap(emailEnabled, emailFormat, directEmailEnabled), nil
}

func (api *notificationsAPI) getPreferencesHandler(r *http.Request, actor notificationsActor) (any, int, error) {
	preferences, err := loadNotificationPreferences(r.Context(), api.pool, actor.userID)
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
	if !validNotificationPreferencesBody(body) {
		return nil, 0, invalidNotificationPreferencesPayload()
	}
	preferences, err := saveNotificationPreferences(r.Context(), api.pool, actor.userID, body)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"preferences": preferences}, 200, nil
}
