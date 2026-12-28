package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func decodeBody[T any](t *testing.T, rec *httptest.ResponseRecorder, status int) T {
	t.Helper()
	require.Equal(t, status, rec.Code, rec.Body.String())
	var body T
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body
}

// mustCustomField creates a field through the settings route.
func mustCustomField(t *testing.T, scope *testenv.Scope, body map[string]any) customfield.Field {
	t.Helper()
	api, _ := newSettingsTestAPI(scope, "admin")
	rec := settingsRequest(api, scope, http.MethodPost, scope.OrgPath("/custom-fields"), body)
	return decodeBody[customFieldEnvelope](t, rec, http.StatusCreated).CustomField
}

func optionIDs(field customfield.Field) map[string]string {
	ids := map[string]string{}
	for _, option := range field.Options {
		ids[option.Value] = option.ID
	}
	return ids
}

func options(values ...string) []map[string]any {
	out := make([]map[string]any, len(values))
	for i, value := range values {
		out[i] = map[string]any{"value": value}
	}
	return out
}

func fieldNames(fields []customfield.Field) []string {
	names := make([]string, len(fields))
	for i, field := range fields {
		names[i] = field.Name
	}
	return names
}

func setFieldValues(api *projectAPI, scope *testenv.Scope, target string, ids []string, values map[string]any) *httptest.ResponseRecorder {
	return projectMutationRequest(api, scope, http.MethodPut, scope.OrgPath("/custom-field-values"),
		map[string]any{"target": target, "ids": ids, "customFields": values})
}

type fieldValuesAnswer struct {
	Values map[string]map[string]any `json:"values"`
}

type fieldJobsAnswer struct {
	Jobs []struct {
		ID                string         `json:"id"`
		CustomFieldValues map[string]any `json:"customFieldValues"`
	} `json:"jobs"`
}

func (a fieldJobsAnswer) ids() []string {
	ids := make([]string, len(a.Jobs))
	for i, job := range a.Jobs {
		ids[i] = job.ID
	}
	return ids
}

func TestCustomFieldSettings(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api, _ := newSettingsTestAPI(scope, "admin")
	path := scope.OrgPath("/custom-fields")

	client := mustCustomField(t, scope, map[string]any{
		"name": " Client ", "type": "single_select", "options": options("Acme", "Globex"),
		"usedOn": []string{"job", "project"}, "required": true, "description": "Who pays",
	})
	require.Equal(t, "Client", client.Name)
	require.Equal(t, "client", client.Key)
	require.Equal(t, []string{"project", "job"}, client.UsedOn)
	require.True(t, client.Required)
	po := mustCustomField(t, scope, map[string]any{"name": "PO number", "type": "text", "usedOn": []string{"job"}})
	require.Equal(t, "po_number", po.Key)
	require.Equal(t, "po_number_2", mustCustomField(t, scope, map[string]any{"name": "PO  number!", "type": "text"}).Key)
	other := mustCustomField(t, scope, map[string]any{"name": "予算", "type": "number"})
	require.Equal(t, "field", other.Key)
	require.Equal(t, []string{"project"}, other.UsedOn, "a field is for projects unless it says otherwise")

	list := func() []customfield.Field {
		return decodeBody[customFieldList](t, settingsRequest(api, scope, http.MethodGet, path, nil), http.StatusOK).CustomFields
	}
	require.Equal(t, []string{"Client", "PO number", "PO  number!", "予算"}, fieldNames(list()), "new fields go last")

	ordered := settingsRequest(api, scope, http.MethodPut, path+"/order", map[string]any{"fieldIds": []string{other.ID, client.ID}})
	require.Equal(t, []string{"予算", "Client", "PO number", "PO  number!"},
		fieldNames(decodeBody[customFieldList](t, ordered, http.StatusOK).CustomFields))

	add := func(value string) customfield.Option {
		rec := settingsRequest(api, scope, http.MethodPost, path+"/"+client.ID+"/options", map[string]any{"value": value})
		return decodeBody[struct{ Option customfield.Option }](t, rec, http.StatusCreated).Option
	}
	initech := add("Initech")
	require.Equal(t, initech, add(" initech "), "the same choice is not added twice")
	require.Equal(t, http.StatusBadRequest, settingsRequest(api, scope, http.MethodPost, path+"/"+po.ID+"/options",
		map[string]any{"value": "x"}).Code)

	renamed := settingsRequest(api, scope, http.MethodPatch, path+"/"+client.ID, map[string]any{"name": "Customer", "required": false})
	field := decodeBody[customFieldEnvelope](t, renamed, http.StatusOK).CustomField
	require.Equal(t, "Customer", field.Name)
	require.False(t, field.Required)
	require.Equal(t, "client", field.Key, "the key stays")
	require.Len(t, field.Options, 3)

	for name, body := range map[string]map[string]any{
		"no name":        {"name": " ", "type": "text"},
		"unknown place":  {"name": "x", "type": "text", "usedOn": []string{"string"}},
		"used nowhere":   {"name": "x", "type": "text", "usedOn": []string{}},
		"unknown type":   {"name": "x", "type": "json"},
		"empty choices":  {"name": "x", "type": "multi_select"},
		"doubled choice": {"name": "x", "type": "multi_select", "options": options("EU", "eu")},
	} {
		rec := settingsRequest(api, scope, http.MethodPost, path, body)
		require.Equal(t, http.StatusBadRequest, rec.Code, "%s: %s", name, rec.Body.String())
	}
	require.Equal(t, http.StatusBadRequest, settingsRequest(api, scope, http.MethodPatch, path+"/"+client.ID, map[string]any{}).Code)
	require.Equal(t, http.StatusNotFound, settingsRequest(api, scope, http.MethodDelete, path+"/"+uuid.NewString(), nil).Code)
	require.Equal(t, http.StatusNoContent, settingsRequest(api, scope, http.MethodDelete, path+"/"+client.ID, nil).Code)
	require.Len(t, list(), 3)
}

func TestCustomFieldSettingsAreForManagers(t *testing.T) {
	testenv.Require(t)
	for role, allowed := range map[string]bool{"localization_manager": true, "developer": false, "translator": false} {
		scope := testenv.Seed(t, testenv.Options{Role: role, WithProject: true})
		api, _ := newSettingsTestAPI(scope, role)
		require.Equal(t, http.StatusOK, settingsRequest(api, scope, http.MethodGet, scope.OrgPath("/custom-fields"), nil).Code)
		rec := settingsRequest(api, scope, http.MethodPost, scope.OrgPath("/custom-fields"), map[string]any{"name": "Client", "type": "text"})
		if allowed {
			require.Equal(t, http.StatusCreated, rec.Code, role)
		} else {
			require.Equal(t, http.StatusForbidden, rec.Code, role)
		}
	}
}

func TestCustomFieldValuesOnJobs(t *testing.T) {
	f := newTaskFixture(t, "admin")
	scope := f.scope
	publisher := &recordingActivityLogPublisher{}
	f.jobs.activityLog = publisher
	market := mustCustomField(t, scope, map[string]any{
		"name": "Market", "type": "multi_select", "options": options("EU", "LATAM", "APAC"), "usedOn": []string{"job"},
	})
	budget := mustCustomField(t, scope, map[string]any{"name": "Budget", "type": "number", "usedOn": []string{"job", "project"}})
	rush := mustCustomField(t, scope, map[string]any{"name": "Rush", "type": "checkbox", "usedOn": []string{"job"}})
	onlyProjects := mustCustomField(t, scope, map[string]any{"name": "Owner", "type": "text"})
	markets := optionIDs(market)
	first, second := f.mustTask(t, taskSeed{}), f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile})
	third := f.mustTask(t, taskSeed{status: "succeeded"})

	list := func(query string) fieldJobsAnswer {
		rec := projectMutationRequest(f.jobs, scope, http.MethodGet, scope.OrgPath("/jobs"+query), nil)
		return decodeBody[fieldJobsAnswer](t, rec, http.StatusOK)
	}
	before := list("").ids()

	answer := decodeBody[fieldValuesAnswer](t, setFieldValues(f.jobs, scope, "job", []string{first, second, first}, map[string]any{
		market.ID: []string{"EU", markets["LATAM"]}, "budget": 1200,
	}), http.StatusOK)
	require.Equal(t, map[string]any{market.ID: []any{markets["EU"], markets["LATAM"]}, budget.ID: 1200.0}, answer.Values[first])
	require.Equal(t, answer.Values[first], answer.Values[second])
	require.Len(t, publisher.recorded(), 2)
	require.Equal(t, "job_updated", publisher.recorded()[0].EventType)
	require.Equal(t, before, list("").ids(), "filling in a field does not move the job in the list")

	// Fields left out keep their value and null clears one, also on a finished job.
	answer = decodeBody[fieldValuesAnswer](t, setFieldValues(f.jobs, scope, "job", []string{second, third}, map[string]any{
		market.ID: nil, budget.ID: 300, rush.ID: true,
	}), http.StatusOK)
	require.Equal(t, map[string]any{budget.ID: 300.0, rush.ID: true}, answer.Values[second])
	require.Equal(t, answer.Values[second], answer.Values[third])

	detail := decodeBody[struct {
		Job struct{ CustomFieldValues map[string]any }
	}](t, projectMutationRequest(f.jobs, scope, http.MethodGet, scope.OrgPath("/jobs/"+second), nil), http.StatusOK)
	require.Equal(t, answer.Values[second], detail.Job.CustomFieldValues)

	require.Equal(t, []string{first}, list("?field="+market.ID+":"+markets["LATAM"]).ids())
	require.Empty(t, list("?field="+market.ID+":"+markets["APAC"]).ids())
	require.ElementsMatch(t, []string{first, second, third},
		list("?field="+market.ID+":"+markets["EU"]+"&field="+market.ID+":none").ids(), "values of one field widen the list")
	require.ElementsMatch(t, []string{second, third}, list("?field="+rush.ID+":true").ids())
	require.Empty(t, list("?field="+rush.ID+":true&field="+market.ID+":"+markets["EU"]).ids(), "fields narrow the list")
	require.Equal(t, first, list("?sortField=-" + budget.ID).ids()[0])
	require.Equal(t, first, list("?sortField=" + budget.ID).ids()[2])
	require.Equal(t, first, list("?sortField=" + market.ID).ids()[0], "jobs without a value stay last")
	require.Equal(t, first, list("?sortField=-" + market.ID).ids()[0])
	inProject := projectMutationRequest(f.jobs, scope, http.MethodGet,
		scope.OrgPath("/projects/"+scope.ProjectID+"/jobs?field="+rush.ID+":true"), nil)
	require.Len(t, decodeBody[fieldJobsAnswer](t, inProject, http.StatusOK).Jobs, 2)
	for _, query := range []string{"?field=x", "?field=" + market.ID, "?sortField=languages"} {
		rec := projectMutationRequest(f.jobs, scope, http.MethodGet, scope.OrgPath("/jobs"+query), nil)
		requireJobError(t, rec, http.StatusBadRequest, "invalid_job_query")
	}

	for name, values := range map[string]map[string]any{
		"unknown field":       {"nope": 1},
		"unknown choice":      {market.ID: []string{"MEA"}},
		"wrong type":          {budget.ID: "12"},
		"not used on jobs":    {onlyProjects.ID: "Ana"},
		"the same field":      {budget.ID: 1, "budget": 2},
		"nothing to set":      {},
		"one good, one wrong": {rush.ID: false, budget.ID: "x"},
	} {
		requireJobError(t, setFieldValues(f.jobs, scope, "job", []string{second}, values), http.StatusBadRequest, "invalid_custom_field_payload")
		require.Equal(t, answer.Values[second], list("?field=" + rush.ID + ":true").Jobs[0].CustomFieldValues, name)
	}
	requireJobError(t, setFieldValues(f.jobs, scope, "string", []string{second}, map[string]any{budget.ID: 1}),
		http.StatusBadRequest, "invalid_custom_field_payload")
	requireJobError(t, setFieldValues(f.jobs, scope, "job", []string{second, "job_gone"}, map[string]any{budget.ID: 1}),
		http.StatusNotFound, "job_not_found")

	settings, _ := newSettingsTestAPI(scope, "admin")
	fieldPath := scope.OrgPath("/custom-fields/" + budget.ID)
	usage := settingsRequest(settings, scope, http.MethodGet, fieldPath+"/usage", nil)
	require.Equal(t, customfield.Usage{JobCount: 3}, decodeBody[struct{ Usage customfield.Usage }](t, usage, http.StatusOK).Usage)
	// Off jobs, the values are hidden, and they come back with the field.
	hide := settingsRequest(settings, scope, http.MethodPatch, fieldPath, map[string]any{"usedOn": []string{"project"}})
	require.Equal(t, http.StatusOK, hide.Code)
	require.NotContains(t, list("").Jobs[0].CustomFieldValues, budget.ID)
	show := settingsRequest(settings, scope, http.MethodPatch, fieldPath, map[string]any{"usedOn": []string{"job"}})
	require.Equal(t, http.StatusOK, show.Code)
	require.Contains(t, list("").Jobs[0].CustomFieldValues, budget.ID)
	// A removed choice goes from the jobs that had it.
	removed := settingsRequest(settings, scope, http.MethodPatch, scope.OrgPath("/custom-fields/"+market.ID), map[string]any{
		"options": []map[string]any{{"id": markets["EU"], "value": "Europe"}},
	})
	require.Equal(t, http.StatusOK, removed.Code, removed.Body.String())
	require.Equal(t, []any{markets["EU"]}, list("?field=" + market.ID + ":" + markets["EU"]).Jobs[0].CustomFieldValues[market.ID])
}

func TestCustomFieldValuesOnJobsAreHeldToWhoManagesThem(t *testing.T) {
	for _, role := range []string{"translator", vendorRole} {
		f := newTaskFixture(t, role)
		scope := f.scope
		if role == "translator" {
			mustSetProjectTeam(t, scope, scope.ProjectID, scope.MustTeam(t, "linguists", "Linguists", "member"))
		}
		job := f.mustTask(t, taskSeed{owner: &scope.UserID})
		_, err := scope.Pool.Exec(t.Context(), `with f as (
				insert into custom_fields (organization_id, key, name, type, used_on_jobs) values ($1, 'po', 'PO', 'text', true) returning id)
			insert into job_custom_field_values (job_id, field_id, value) select $2, id, '"PO-1"' from f`, scope.OrganizationID, job)
		require.NoError(t, err)
		rec := setFieldValues(f.jobs, scope, "job", []string{job}, map[string]any{"po": "PO-2"})
		require.Equal(t, http.StatusForbidden, rec.Code, "%s: %s", role, rec.Body.String())
		page := projectMutationRequest(f.jobs, scope, http.MethodGet, scope.OrgPath("/jobs/"+job), nil)
		require.Equal(t, http.StatusOK, page.Code)
		require.Equal(t, role == "translator", strings.Contains(page.Body.String(), "PO-1"), role)
		assigned := projectMutationRequest(f.jobs, scope, http.MethodGet, scope.OrgPath("/jobs?relationship=assigned"), nil)
		require.Equal(t, role == "translator", strings.Contains(assigned.Body.String(), "PO-1"), role)
	}
	// Whoever made the job may fill it in.
	f := newTaskFixture(t, "translator")
	mustSetProjectTeam(t, f.scope, f.scope.ProjectID, f.scope.MustTeam(t, "linguists", "Linguists", "member"))
	mine := mustProjectJob(t, f.scope, projectJobSeed{createdByUserID: &f.scope.UserID})
	_, err := f.scope.Pool.Exec(t.Context(),
		`insert into custom_fields (organization_id, key, name, type, used_on_jobs) values ($1, 'po', 'PO', 'text', true)`, f.scope.OrganizationID)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, setFieldValues(f.jobs, f.scope, "job", []string{mine}, map[string]any{"po": "PO-2"}).Code)
}

func TestCustomFieldValuesOnProjects(t *testing.T) {
	api, scope := sharedProjectAPI(t, "admin", "", nil)
	region := mustCustomField(t, scope, map[string]any{"name": "Region", "type": "single_select", "options": options("EU", "US")})
	regions := optionIDs(region)
	type projectAnswer struct {
		Project struct {
			ID                string
			CustomFieldValues map[string]any
		}
	}
	answer := decodeBody[fieldValuesAnswer](t, setFieldValues(api, scope, "project", []string{scope.ProjectID}, map[string]any{"region": "eu"}), http.StatusOK)
	want := map[string]any{region.ID: regions["EU"]}
	require.Equal(t, want, answer.Values[scope.ProjectID])
	page := projectMutationRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID), nil)
	require.Equal(t, want, decodeBody[projectAnswer](t, page, http.StatusOK).Project.CustomFieldValues)
	all := projectMutationRequest(api, scope, http.MethodGet, scope.OrgPath("/projects"), nil)
	require.Contains(t, all.Body.String(), regions["EU"])

	archiveCopySource(t, scope)
	body := map[string]any{"name": "New", "sourceLocale": "en", "targetLocales": []string{"fr"}, "customFields": map[string]any{region.ID: "APAC"}}
	refused := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), body)
	require.Equal(t, http.StatusBadRequest, refused.Code)
	require.Contains(t, refused.Body.String(), "customFields."+region.ID)
	body["customFields"] = map[string]any{region.ID: regions["US"]}
	created := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects"), body)
	require.Equal(t, map[string]any{region.ID: regions["US"]}, decodeBody[projectAnswer](t, created, http.StatusCreated).Project.CustomFieldValues,
		"the refused request left no project behind")

	outsider, other := sharedProjectAPI(t, "translator", "", nil)
	rec := setFieldValues(outsider, other, "project", []string{other.ProjectID}, map[string]any{"region": "eu"})
	require.Equal(t, http.StatusForbidden, rec.Code)
	mixed := setFieldValues(api, scope, "project", []string{scope.ProjectID, other.ProjectID}, map[string]any{"region": "us"})
	require.Equal(t, http.StatusNotFound, mixed.Code, "another workspace's project")
}
