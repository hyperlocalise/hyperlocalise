package main

import (
	"encoding/json"
	"net/http"
	"slices"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type notificationChoices struct {
	Preferences struct {
		AvailableTasks bool              `json:"availableTasks"`
		InboxOff       []string          `json:"inboxOff"`
		EmailOff       []string          `json:"emailOff"`
		ProjectLevels  map[string]string `json:"projectLevels"`
	} `json:"preferences"`
}

func putNotificationChoices(t *testing.T, api *notificationsAPI, scope *testenv.Scope, path, body string) notificationChoices {
	t.Helper()
	rec := notificationsServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPut, scope.OrgPath(path), body))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var saved notificationChoices
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &saved))
	return saved
}

func TestNotificationsFollowTheReadersChoices(t *testing.T) {
	api, scope := notificationsTestAPI(t, "admin")
	issueID, _ := mustOrgIssueFull(t, scope, scope.ProjectID, 1, "x", "", "", nil)
	for _, notifType := range []string{"mentioned", "comment", "assigned", "status_changed"} {
		mustNotification(t, scope, scope.ProjectID, issueID, scope.UserID, notifType, notifType, nil, nil)
	}
	shown := func() []string {
		t.Helper()
		rec := notificationsServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/notifications"), ""))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var list struct {
			Notifications []struct {
				ID   string `json:"id"`
				Type string `json:"type"`
			} `json:"notifications"`
			Total int `json:"total"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &list))
		require.Len(t, list.Notifications, list.Total)

		rec = notificationsServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/notifications/unread-count"), ""))
		require.JSONEq(t, string(mustJSON(map[string]int{"unreadCount": list.Total})), rec.Body.String())
		types := []string{}
		for _, notification := range list.Notifications {
			types = append(types, notification.Type)
		}
		slices.Sort(types)
		return types
	}
	require.Equal(t, []string{"assigned", "comment", "mentioned", "status_changed"}, shown())

	const preferences, project = "/notification-preferences", "/notification-preferences/projects/"
	putNotificationChoices(t, api, scope, preferences, `{"emailEnabled":true,"emailFormat":"digest","inboxOff":["queries"],"emailOff":[]}`)
	require.Equal(t, []string{"comment", "mentioned"}, shown())

	saved := putNotificationChoices(t, api, scope, project+scope.ProjectID, `{"level":"mentions"}`)
	require.Equal(t, map[string]string{scope.ProjectID: "mentions"}, saved.Preferences.ProjectLevels)
	require.Equal(t, []string{"queries"}, saved.Preferences.InboxOff)
	require.Equal(t, []string{"mentioned"}, shown())

	// What is hidden is not marked as read, so an email about it can still go out.
	rec := notificationsServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPost, scope.OrgPath("/notifications/read-all"), ""))
	require.JSONEq(t, `{"markedCount":1}`, rec.Body.String())

	putNotificationChoices(t, api, scope, project+scope.ProjectID, `{"level":"muted"}`)
	require.Empty(t, shown())

	// The link in an email opens a notification that the Inbox hides.
	var id string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select id from issue_notifications where recipient_user_id = $1 and type = 'assigned'`, scope.UserID).Scan(&id))
	rec = notificationsServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, scope.OrgPath("/notifications/"+id), ""))
	require.Equal(t, http.StatusOK, rec.Code)

	saved = putNotificationChoices(t, api, scope, project+scope.ProjectID, `{"level":"all"}`)
	require.Empty(t, saved.Preferences.ProjectLevels)
}

func TestNotificationChoicesAndTasksToClaim(t *testing.T) {
	api, scope := notificationsTestAPI(t, "admin")
	const path = "/notification-preferences"
	put := func(fields string) notificationChoices {
		return putNotificationChoices(t, api, scope, path, `{"emailEnabled":true,"emailFormat":"digest"`+fields+`}`)
	}

	saved := put(`,"inboxOff":["claimable","qa","claimable"],"emailOff":[]`)
	require.True(t, saved.Preferences.AvailableTasks, "still wanted by email")
	require.Equal(t, []string{"claimable", "qa"}, saved.Preferences.InboxOff)

	saved = put(`,"inboxOff":["claimable"],"emailOff":["claimable"]`)
	require.False(t, saved.Preferences.AvailableTasks)

	// Clients from before the groups send one setting, and none of the groups.
	require.Equal(t, []string{"claimable"}, put("").Preferences.InboxOff)
	saved = put(`,"availableTasks":true`)
	require.True(t, saved.Preferences.AvailableTasks)
	require.Empty(t, saved.Preferences.InboxOff)
	require.Empty(t, saved.Preferences.EmailOff)
	saved = put(`,"availableTasks":false`)
	require.Equal(t, []string{"claimable"}, saved.Preferences.InboxOff)
	require.Equal(t, []string{"claimable"}, saved.Preferences.EmailOff)
}

func TestNotificationChoicesRefuseWhatDoesNotExist(t *testing.T) {
	api, scope := notificationsTestAPI(t, "admin")
	other := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	for _, test := range []struct {
		path, body string
		status     int
	}{
		{"/notification-preferences", `{"emailEnabled":true,"emailFormat":"digest","inboxOff":["news"]}`, http.StatusBadRequest},
		{"/notification-preferences/projects/" + scope.ProjectID, `{"level":"loud"}`, http.StatusBadRequest},
		{"/notification-preferences/projects/" + other.ProjectID, `{"level":"muted"}`, http.StatusNotFound},
	} {
		rec := notificationsServe(api, scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPut, scope.OrgPath(test.path), test.body))
		require.Equal(t, test.status, rec.Code, test.body)
	}
}

func TestNotificationEmailsOnceADay(t *testing.T) {
	api, scope := notificationsTestAPI(t, "admin")
	putNotificationChoices(t, api, scope, "/notification-preferences", `{"emailEnabled":true,"emailFormat":"daily"}`)
	var format string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select email_format from user_notification_preferences where user_id = $1`, scope.UserID).Scan(&format))
	require.Equal(t, "daily", format)
}

func TestSlackChoices(t *testing.T) {
	api, scope := notificationsTestAPI(t, "admin")
	slackOff := func() []string {
		t.Helper()
		var groups []string
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select slack_off from user_notification_preferences where user_id = $1`, scope.UserID).Scan(&groups))
		return groups
	}
	// A client that doesn't know Slack leaves it as everyone starts, and then as it is.
	const older = `{"emailEnabled":true,"emailFormat":"digest"}`
	putNotificationChoices(t, api, scope, "/notification-preferences", older)
	require.ElementsMatch(t, defaultSlackOff, slackOff())
	putNotificationChoices(t, api, scope, "/notification-preferences", `{"emailEnabled":true,"emailFormat":"digest","slackOff":["qa"]}`)
	putNotificationChoices(t, api, scope, "/notification-preferences", older)
	require.Equal(t, []string{"qa"}, slackOff())
}
