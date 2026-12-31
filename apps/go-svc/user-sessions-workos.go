package main

import (
	"context"
	"net/http"
	"net/url"
	"time"
)

const workosSessionPageSize = "100"

// workosUserSession is a sign-in of a person that WorkOS still renews.
type workosUserSession struct {
	ID        string    `json:"id"`
	Status    string    `json:"status"`
	UserAgent *string   `json:"user_agent"`
	CreatedAt time.Time `json:"created_at"`
	ExpiresAt time.Time `json:"expires_at"`
}

// ListActiveSessions returns the person's sessions, newest first.
func (c *liveMemberWorkos) ListActiveSessions(ctx context.Context, workosUserID string) ([]workosUserSession, error) {
	query := url.Values{"limit": {workosSessionPageSize}, "order": {"desc"}}
	path := "/user_management/users/" + url.PathEscape(workosUserID) + "/sessions?"
	now := time.Now()
	var active []workosUserSession
	for {
		var page struct {
			Data         []workosUserSession `json:"data"`
			ListMetadata struct {
				After *string `json:"after"`
			} `json:"list_metadata"`
		}
		if err := c.doJSON(ctx, http.MethodGet, path+query.Encode(), nil, &page); err != nil {
			return nil, err
		}
		for _, session := range page.Data {
			if session.Status == "active" && session.ExpiresAt.After(now) {
				active = append(active, session)
			}
		}
		after := page.ListMetadata.After
		if after == nil || *after == "" || *after == query.Get("after") {
			return active, nil
		}
		query.Set("after", *after)
	}
}

// RevokeSession ends a session: its refresh token is refused from then on.
func (c *liveMemberWorkos) RevokeSession(ctx context.Context, sessionID string) error {
	return c.doJSON(ctx, http.MethodPost, "/user_management/sessions/revoke", map[string]string{"session_id": sessionID}, nil)
}
