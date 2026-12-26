package main

import (
	"net/http"
	"strings"
)

// A project's syncs live in the web app, which holds the services' credentials and the queue that
// runs them (src/lib/projects/iris-sync-actions.ts). These routes check who asks and pass it on.

func (api *projectAPI) registerContentSync(route func(string, func(*http.Request, projectActor) (any, int, error)), project string) {
	sync := project + "/content-sync"
	route("GET "+sync, bindActor(api, (*projectAPI).contentSyncHandler))
	route("GET "+sync+"/sources", bindActor(api, (*projectAPI).contentSyncSourcesHandler))
	route("GET "+sync+"/connections", bindActor(api, (*projectAPI).contentSyncConnectionsHandler))
	route("GET "+sync+"/zendesk-sections", bindActor(api, (*projectAPI).contentSyncZendeskSectionsHandler))
	route("POST "+sync, bindActor(api, (*projectAPI).createContentSyncHandler))
	route("PUT "+sync, bindActor(api, (*projectAPI).updateContentSyncHandler))
	route("DELETE "+sync, bindActor(api, (*projectAPI).deleteContentSyncHandler))
	route("POST "+sync+"/runs", bindActor(api, (*projectAPI).startContentSyncHandler))
}

// contentSyncHandler answers with one sync, its settings and its recent runs.
func (api *projectAPI) contentSyncHandler(r *http.Request, actor projectActor) (any, int, error) {
	return api.readContentSync(r, actor, "content_sync_get")
}

// contentSyncSourcesHandler lists everything that brings content into the project.
func (api *projectAPI) contentSyncSourcesHandler(r *http.Request, actor projectActor) (any, int, error) {
	return api.readContentSync(r, actor, "content_sync_sources")
}

// contentSyncConnectionsHandler lists the repositories and service accounts a sync can use.
func (api *projectAPI) contentSyncConnectionsHandler(r *http.Request, actor projectActor) (any, int, error) {
	return api.manageContentSync(r, actor, "content_sync_connections", nil)
}

func (api *projectAPI) contentSyncZendeskSectionsHandler(r *http.Request, actor projectActor) (any, int, error) {
	return api.manageContentSync(r, actor, "content_sync_zendesk_sections", nil)
}

func (api *projectAPI) createContentSyncHandler(r *http.Request, actor projectActor) (any, int, error) {
	return api.saveContentSync(r, actor, "content_sync_create")
}

func (api *projectAPI) updateContentSyncHandler(r *http.Request, actor projectActor) (any, int, error) {
	return api.saveContentSync(r, actor, "content_sync_update")
}

func (api *projectAPI) deleteContentSyncHandler(r *http.Request, actor projectActor) (any, int, error) {
	return api.manageContentSync(r, actor, "content_sync_delete", nil)
}

// startContentSyncHandler runs a sync now.
func (api *projectAPI) startContentSyncHandler(r *http.Request, actor projectActor) (any, int, error) {
	return api.manageContentSync(r, actor, "content_sync_run", nil)
}

func (api *projectAPI) saveContentSync(r *http.Request, actor projectActor, action string) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	var body struct {
		SyncConfig map[string]any `json:"syncConfig"`
		Schedule   string         `json:"schedule"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	return api.manageContentSync(r, actor, action, map[string]any{"syncConfig": body.SyncConfig, "schedule": body.Schedule})
}

// readContentSync is for people of the project's teams. Grants share languages, not where the
// project's content comes from, so someone who only has those is answered as if it weren't there.
func (api *projectAPI) readContentSync(r *http.Request, actor projectActor, action string) (any, int, error) {
	projectID := strings.TrimSpace(r.PathValue("projectId"))
	if err := api.requireAccessibleNativeProject(r.Context(), actor, projectID); err != nil {
		return nil, 0, err
	}
	return callContentSync(r, actor, projectID, action, nil)
}

func (api *projectAPI) manageContentSync(r *http.Request, actor projectActor, action string, body map[string]any) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID := strings.TrimSpace(r.PathValue("projectId"))
	if err := api.requireAccessibleNativeProject(r.Context(), actor, projectID); err != nil {
		return nil, 0, err
	}
	if _, err := api.requireProjectManagement(r.Context(), actor, projectID); err != nil {
		return nil, 0, err
	}
	return callContentSync(r, actor, projectID, action, body)
}

func callContentSync(r *http.Request, actor projectActor, projectID, action string, body map[string]any) (any, int, error) {
	payload := workflowPayload(actor, projectID, body)
	for _, name := range []string{"syncId", "connectionId", "gitlabConnectionId", "contentfulConnectionId"} {
		if value := strings.TrimSpace(r.URL.Query().Get(name)); value != "" {
			payload[name] = value
		}
	}
	return callProjectWorkflow(r.Context(), action, payload)
}
