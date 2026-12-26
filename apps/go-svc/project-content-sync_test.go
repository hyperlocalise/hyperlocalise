package main

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

type contentSyncHandler = func(*projectAPI, *http.Request, projectActor) (any, int, error)

func TestContentSyncForwardsToTheWebApp(t *testing.T) {
	admin := projectActor{userID: "user_1", organizationID: "org_1", role: "admin"}
	settings := `{"syncConfig":{"provider":"github"},"schedule":"daily","userId":"someone_else"}`
	saved := map[string]any{"syncConfig": map[string]any{"provider": "github"}, "schedule": "daily"}
	for action, tc := range map[string]struct {
		method, target, body string
		fn                   contentSyncHandler
		sent                 map[string]any
	}{
		"content_sync_get":     {http.MethodGet, "/?syncId=sync_1", "", (*projectAPI).contentSyncHandler, map[string]any{"syncId": "sync_1"}},
		"content_sync_sources": {http.MethodGet, "/", "", (*projectAPI).contentSyncSourcesHandler, map[string]any{}},
		"content_sync_connections": {
			http.MethodGet, "/?gitlabConnectionId=gl_1&contentfulConnectionId=cf_1&userId=someone_else", "",
			(*projectAPI).contentSyncConnectionsHandler,
			map[string]any{"gitlabConnectionId": "gl_1", "contentfulConnectionId": "cf_1"},
		},
		"content_sync_zendesk_sections": {
			http.MethodGet, "/?connectionId=zd_1", "", (*projectAPI).contentSyncZendeskSectionsHandler, map[string]any{"connectionId": "zd_1"},
		},
		"content_sync_create": {http.MethodPost, "/", settings, (*projectAPI).createContentSyncHandler, saved},
		"content_sync_update": {
			http.MethodPut, "/?syncId=sync_1", settings, (*projectAPI).updateContentSyncHandler,
			map[string]any{"syncConfig": saved["syncConfig"], "schedule": "daily", "syncId": "sync_1"},
		},
		"content_sync_delete": {http.MethodDelete, "/?syncId=sync_1", "", (*projectAPI).deleteContentSyncHandler, map[string]any{"syncId": "sync_1"}},
		"content_sync_run":    {http.MethodPost, "/?syncId=sync_1", "", (*projectAPI).startContentSyncHandler, map[string]any{"syncId": "sync_1"}},
	} {
		t.Run(action, func(t *testing.T) {
			calls, err := projectFileCall(t, tc.fn, tc.method, tc.target, tc.body, admin)
			require.NoError(t, err)
			require.Len(t, *calls, 1)
			require.Equal(t, action, (*calls)[0]["action"])
			sent := map[string]any{"organizationId": "org_1", "userId": "user_1", "projectId": "proj_1"}
			for key, value := range tc.sent {
				sent[key] = value
			}
			require.Equal(t, sent, (*calls)[0]["payload"])
		})
	}
}

func TestChangingContentSyncNeedsProjectRights(t *testing.T) {
	translator := projectActor{userID: "user_1", organizationID: "org_1", role: "translator"}
	for _, fn := range []contentSyncHandler{
		(*projectAPI).contentSyncConnectionsHandler, (*projectAPI).contentSyncZendeskSectionsHandler,
		(*projectAPI).createContentSyncHandler, (*projectAPI).updateContentSyncHandler,
		(*projectAPI).deleteContentSyncHandler, (*projectAPI).startContentSyncHandler,
	} {
		calls, err := projectFileCall(t, fn, http.MethodPost, "/", `{}`, translator)
		requireForbidden(t, err)
		require.Empty(t, *calls)
	}
	for _, fn := range []contentSyncHandler{(*projectAPI).contentSyncHandler, (*projectAPI).contentSyncSourcesHandler} {
		calls, err := projectFileCall(t, fn, http.MethodGet, "/", "", translator)
		require.NoError(t, err)
		require.Len(t, *calls, 1)
	}
}

func TestContentSyncOfAProjectOutsideTheTeamIsNotFound(t *testing.T) {
	for _, role := range []string{"translator", "developer"} {
		actor := projectActor{userID: "user_1", organizationID: "org_1", role: role}
		r, err := http.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
		require.NoError(t, err)
		r.SetPathValue("projectId", "proj_1")
		_, _, err = (&projectAPI{pool: existsBoolPool{exists: false}}).contentSyncHandler(r, actor)
		requireProjectFailure(t, err, http.StatusNotFound, "project_not_found")
	}
}
