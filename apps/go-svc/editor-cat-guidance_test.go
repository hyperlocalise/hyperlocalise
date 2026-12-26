package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

type guidanceBody struct {
	Guidance struct {
		StyleGuide         string `json:"styleGuide"`
		TaskScoped         bool   `json:"taskScoped"`
		GuidelineDocuments []struct {
			Title   string  `json:"title"`
			Content *string `json:"content"`
		} `json:"guidelineDocuments"`
	} `json:"guidance"`
}

func (b guidanceBody) titles() []string {
	titles := []string{}
	for _, document := range b.Guidance.GuidelineDocuments {
		titles = append(titles, document.Title)
	}
	return titles
}

func decodeGuidance(t *testing.T, rec *httptest.ResponseRecorder) guidanceBody {
	t.Helper()
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body guidanceBody
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body
}

// mustGuideline seeds a guideline document, assigned to the named projects.
func (f taskFixture) mustGuideline(t *testing.T, title string, global bool, projectIDs ...string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into guideline_documents (
            id, organization_id, is_global, title, filename, content_type, byte_size,
            storage_location_id, storage_key, content, status
        ) values ($1, $2, $3, $4::text, 'voice.md', 'text/markdown', 10, 'r2-primary', 'guidelines/' || $4::text, 'Text of ' || $4::text, 'ready')`,
		id, f.scope.OrganizationID, global, title)
	require.NoError(t, err)
	for _, projectID := range projectIDs {
		_, err := f.scope.Pool.Exec(t.Context(), `
            insert into guideline_document_projects (document_id, organization_id, project_id) values ($1, $2, $3)`,
			id, f.scope.OrganizationID, projectID)
		require.NoError(t, err)
	}
	return id
}

func (f taskFixture) mustSecondProject(t *testing.T) string {
	t.Helper()
	id := "project_" + uuid.NewString()
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into projects (id, organization_id, name, translation_context) values ($1, $2, 'Other', 'Other style')`,
		id, f.scope.OrganizationID)
	require.NoError(t, err)
	return id
}

// A member reads the guidance of the project they work in: all of it through the team, and the
// same through an open task there, but never another project's.
func TestEditorGuidance(t *testing.T) {
	for name, role := range map[string]string{"team": "admin", "member with a task": "translator"} {
		t.Run(name, func(t *testing.T) {
			f := newTaskFixture(t, role)
			throughTask := role == "translator"
			f.editor.autumn = stubAutumnChecker{allowed: true}
			_, err := f.scope.Pool.Exec(t.Context(), `update projects set translation_context='Be brief' where id=$1`, f.scope.ProjectID)
			require.NoError(t, err)
			other := f.mustSecondProject(t)
			assigned := f.mustGuideline(t, "Assigned", false, f.scope.ProjectID)
			f.mustGuideline(t, "Global", true)
			f.mustGuideline(t, "Unassigned", false)
			elsewhere := f.mustGuideline(t, "Elsewhere", false, other)

			if throughTask {
				require.Equal(t, http.StatusNotFound, f.cat(http.MethodGet, "/guidance", "").Code, "no open task yet")
				require.Equal(t, http.StatusNotFound, f.cat(http.MethodGet, "/guidance/documents/"+assigned, "").Code)
				f.mustTask(t, taskSeed{})
			}

			body := decodeGuidance(t, f.cat(http.MethodGet, "/guidance", ""))
			require.Equal(t, "Be brief", body.Guidance.StyleGuide)
			require.ElementsMatch(t, []string{"Assigned", "Global"}, body.titles())
			require.Nil(t, body.Guidance.GuidelineDocuments[0].Content, "the list leaves the text out")
			require.Equal(t, throughTask, body.Guidance.TaskScoped)

			document := f.cat(http.MethodGet, "/guidance/documents/"+assigned, "")
			require.Equal(t, http.StatusOK, document.Code, document.Body.String())
			require.Contains(t, document.Body.String(), "Text of Assigned")
			require.Equal(t, http.StatusNotFound, f.cat(http.MethodGet, "/guidance/documents/"+elsewhere, "").Code)
			require.Equal(t, http.StatusNotFound, f.cat(http.MethodGet, "/guidance/documents/not-an-id", "").Code)
		})
	}
}

// Vendors may not read guidelines, not even those of a project they have an open task in.
func TestEditorGuidanceIsClosedToVendors(t *testing.T) {
	require.False(t, editorScopeProject.allowsVendor())

	f := newTaskFixture(t, vendorRole)
	f.editor.autumn = stubAutumnChecker{allowed: true}
	document := f.mustGuideline(t, "Global", true)
	f.mustTask(t, taskSeed{})
	require.Equal(t, http.StatusOK, f.queue(f.path, "fr", "").Code, "their task is open")
	require.Equal(t, http.StatusForbidden, f.cat(http.MethodGet, "/guidance", "").Code)
	require.Equal(t, http.StatusForbidden, f.cat(http.MethodGet, "/guidance/documents/"+document, "").Code)
}

// The style guide is on every plan; guideline documents are not.
func TestEditorGuidanceWithoutTheGuidelinesFeature(t *testing.T) {
	f := newTaskFixture(t, "admin")
	document := f.mustGuideline(t, "Global", true)
	for name, checker := range map[string]autumnChecker{"off": stubAutumnChecker{}, "not configured": nil} {
		t.Run(name, func(t *testing.T) {
			f.editor.autumn = checker
			require.Empty(t, decodeGuidance(t, f.cat(http.MethodGet, "/guidance", "")).Guidance.GuidelineDocuments)
			require.Equal(t, http.StatusForbidden, f.cat(http.MethodGet, "/guidance/documents/"+document, "").Code)
		})
	}
}
