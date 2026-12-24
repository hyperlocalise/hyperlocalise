package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type memoryProjectsResponse struct {
	Projects []memoryProjectRecord `json:"projects"`
	Total    int                   `json:"total"`
	Error    string                `json:"error"`
}

func memoryProjectsCall(t *testing.T, api *memoryAPI, scope *testenv.Scope, method, path, body string, status int) memoryProjectsResponse {
	t.Helper()
	rec := memoryRequest(api, scope, method, path, body)
	require.Equal(t, status, rec.Code, rec.Body.String())
	var out memoryProjectsResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
	return out
}

func memoryNames(memories []memoryProjectMemory) []string {
	names := []string{}
	for _, memory := range memories {
		names = append(names, memory.Name)
	}
	return names
}

func TestMemorySaveProjectsBatch(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	brand := scope.MustMemory(t, "", "Brand")
	product := scope.MustMemory(t, "", "Product")
	one, two := scope.MustProject(t, "project_"+uuid.NewString()[:8], "One"), scope.MustProject(t, "project_"+uuid.NewString()[:8], "Two")
	mustAttachMemory(t, scope, one, brand)
	path := scope.OrgPath("/translation-memories/" + product + "/projects")

	saved := memoryProjectsCall(t, api, scope, "PUT", path, `{"attach":[{"projectId":"`+one+`"},{"projectId":"`+two+`","role":"working","matchPenalty":5}]}`, 200).Projects
	require.Len(t, saved, 2)
	byID := map[string]memoryProjectRecord{saved[0].ProjectID: saved[0], saved[1].ProjectID: saved[1]}
	require.Equal(t, "reference", byID[one].Role)
	require.Equal(t, []string{"Brand", "Product"}, memoryNames(byID[one].Memories), "a new memory goes last")
	require.Equal(t, "working", byID[two].Role)
	require.Equal(t, 5, byID[two].MatchPenalty)

	// One save changes a role, reorders and removes. Fields left out keep their value.
	saved = memoryProjectsCall(t, api, scope, "PUT", path, `{"update":[{"projectId":"`+one+`","role":"master","autoPromote":false}],"detach":["`+two+`"],
		"orders":[{"projectId":"`+one+`","memoryIds":["`+product+`","`+brand+`"]}]}`, 200).Projects
	require.Len(t, saved, 1)
	require.Equal(t, "master", saved[0].Role)
	require.False(t, saved[0].AutoPromote)
	require.Equal(t, []string{"Product", "Brand"}, memoryNames(saved[0].Memories))
	saved = memoryProjectsCall(t, api, scope, "PUT", path, `{"update":[{"projectId":"`+one+`","matchPenalty":10}]}`, 200).Projects
	require.Equal(t, "master", saved[0].Role)
	require.False(t, saved[0].AutoPromote)
	require.Equal(t, 10, saved[0].MatchPenalty)

	// The project's own list follows the order.
	rec := memoryRequest(api, scope, "GET", scope.OrgPath("/projects/"+one+"/translation-memories"), "")
	var attachments struct {
		Attachments []projectMemoryAttachment `json:"attachments"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &attachments))
	require.Equal(t, product, attachments.Attachments[0].MemoryID)
}

func TestMemorySaveProjectsRefusesWithoutSaving(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	product := scope.MustMemory(t, "", "Product")
	brand := scope.MustMemory(t, "", "Brand")
	one, two := scope.MustProject(t, "project_"+uuid.NewString()[:8], "One"), scope.MustProject(t, "project_"+uuid.NewString()[:8], "Two")
	mustAttachMemory(t, scope, one, product)
	path := scope.OrgPath("/translation-memories/" + product + "/projects")

	for name, tc := range map[string]struct {
		body   string
		status int
		code   string
	}{
		"order misses a memory added since": {`{"attach":[{"projectId":"` + two + `"}],"orders":[{"projectId":"` + one + `","memoryIds":["` + product + `","` + brand + `"]}]}`, 409, "memory_projects_stale"},
		"unknown project":                   {`{"attach":[{"projectId":"` + two + `"},{"projectId":"project_nope"}]}`, 404, "project_not_found"},
		"both attached and detached":        {`{"attach":[{"projectId":"` + two + `"}],"detach":["` + two + `"]}`, 400, "invalid_memory_payload"},
		"a priority outside an order":       {`{"attach":[{"projectId":"` + two + `","priority":1}]}`, 400, "invalid_memory_payload"},
		"a bad role":                        {`{"attach":[{"projectId":"` + two + `","role":"boss"}]}`, 400, "invalid_memory_role"},
		"nothing":                           {`{}`, 400, "invalid_memory_payload"},
	} {
		t.Run(name, func(t *testing.T) {
			require.Equal(t, tc.code, memoryProjectsCall(t, api, scope, "PUT", path, tc.body, tc.status).Error)
			saved := memoryProjectsCall(t, api, scope, "GET", path, "", 200).Projects
			require.Len(t, saved, 1)
			require.Equal(t, one, saved[0].ProjectID)
		})
	}

	// A project that stopped using the memory since the dialog opened.
	require.Equal(t, "memory_projects_stale", memoryProjectsCall(t, api, scope, "PUT", path, `{"update":[{"projectId":"`+two+`","role":"working"}],"detach":["`+one+`"]}`, 409).Error)
	require.Len(t, memoryProjectsCall(t, api, scope, "GET", path, "", 200).Projects, 1)
}

func TestMemorySaveProjectsNeedsMemoryRights(t *testing.T) {
	for _, role := range []string{"reviewer", "translator"} {
		api, scope := memoryTestAPI(t, role)
		product := scope.MustMemory(t, "", "Product")
		base := scope.OrgPath("/translation-memories/" + product)
		require.Equal(t, "forbidden", memoryProjectsCall(t, api, scope, "PUT", base+"/projects", `{"attach":[{"projectId":"project_x"}]}`, 403).Error)
		require.Equal(t, "forbidden", memoryProjectsCall(t, api, scope, "GET", base+"/assignable-projects", "", 403).Error)
	}
}

func TestMemoryAssignableProjects(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	product := scope.MustMemory(t, "", "Product")
	brand := scope.MustMemory(t, "", "Brand")
	used := scope.MustProject(t, "project_"+uuid.NewString()[:8], "Onboarding used")
	free := scope.MustProject(t, "project_"+uuid.NewString()[:8], "Onboarding emails")
	scope.MustProject(t, "project_"+uuid.NewString()[:8], "100% app")
	scope.MustProject(t, "project_"+uuid.NewString()[:8], "Billing")
	mustAttachMemory(t, scope, used, product)
	mustAttachMemory(t, scope, free, brand)
	path := scope.OrgPath("/translation-memories/" + product + "/assignable-projects")

	found := memoryProjectsCall(t, api, scope, "GET", path+"?search=ONB", "", 200)
	require.Equal(t, 1, found.Total)
	require.Equal(t, "Onboarding emails", found.Projects[0].ProjectName)
	require.Equal(t, []string{"Brand"}, memoryNames(found.Projects[0].Memories))
	require.NotNil(t, found.Projects[0].TargetLocales)
	require.Equal(t, 1, memoryProjectsCall(t, api, scope, "GET", path+"?search=%25", "", 200).Total)
}

// Two memories with the same exact match: the one first in the project's order is offered first.
func TestEditorCatConcordanceFollowsMemoryOrder(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	for i, name := range []string{"Older", "Newer"} {
		memoryID := scope.MustMemory(t, "", name)
		_, err := scope.Pool.Exec(t.Context(), `insert into project_memories (organization_id, project_id, memory_id, priority) values ($1, $2, $3, $4)`, scope.OrganizationID, scope.ProjectID, memoryID, i)
		require.NoError(t, err)
		mustMemoryEntry(t, scope, memoryID, "en", "fr", "Save", name+" text")
	}
	first := func() string {
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/concordance"), `{"sourceLocale":"en","targetLocale":"fr","sourceText":"Save","key":"save"}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Concordance struct {
				Matches []editorCatMemoryMatch `json:"translationMemoryMatches"`
			} `json:"concordance"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Concordance.Matches, 2)
		return body.Concordance.Matches[0].TargetText
	}
	require.Equal(t, "Older text", first())
	_, err := scope.Pool.Exec(t.Context(), `update project_memories set priority = 1 - priority where project_id = $1`, scope.ProjectID)
	require.NoError(t, err)
	require.Equal(t, "Newer text", first())
}
