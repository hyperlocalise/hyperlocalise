package main

import (
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestEditorCatSetMaxLengths(t *testing.T) {
	type fixture struct {
		api                         *editorCatAPI
		scope                       *testenv.Scope
		title, button, copy, others string
	}
	setUp := func(t *testing.T) fixture {
		api, scope := editorCatTestAPI(t, "localization_manager")
		file := mustEditorCatSourceFile(t, scope, "a.json")
		f := fixture{
			api: api, scope: scope,
			title:  mustEditorCatKey(t, scope, file, "title", "Welcome"),
			button: mustEditorCatKey(t, scope, file, "button", "Save"),
			copy:   mustEditorCatKey(t, scope, file, "copy", "Save"),
			others: mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "b.json"), "other", "Other"),
		}
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set max_length=20 where id=$1`, f.title)
		require.NoError(t, err)
		return f
	}
	post := func(t *testing.T, f fixture, rest string, ids ...string) (int, string) {
		t.Helper()
		rec := editorCatRequestScope(f.api, f.scope, http.MethodPost, editorCatPathFor(f.scope, "/files/detail/cat/strings/max-length"),
			`{"sourcePath":"a.json","externalStringIds":["`+strings.Join(ids, `","`)+`"]`+rest+`}`)
		return rec.Code, rec.Body.String()
	}
	// 0 stands for no limit.
	limits := func(t *testing.T, f fixture) []int {
		t.Helper()
		found := make([]int, 4)
		for i, id := range []string{f.title, f.button, f.copy, f.others} {
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
				`select coalesce(max_length, 0) from project_translation_keys where id=$1`, id).Scan(&found[i]))
		}
		return found
	}

	t.Run("sets and removes one limit, and counts the strings it changed", func(t *testing.T) {
		f := setUp(t)
		code, body := post(t, f, `,"maxLength":20`, f.title, f.button, f.others)
		require.Equal(t, http.StatusOK, code, body)
		// The title had that limit, and the last string is in another file.
		require.JSONEq(t, `{"updatedCount":1,"maxLength":20}`, body)
		require.Equal(t, []int{20, 20, 0, 0}, limits(t, f))

		code, body = post(t, f, `,"maxLength":null`, f.title, f.button)
		require.Equal(t, http.StatusOK, code, body)
		require.JSONEq(t, `{"updatedCount":2,"maxLength":null}`, body)
		require.Equal(t, []int{0, 0, 0, 0}, limits(t, f))
	})

	t.Run("covers the copies of a merged row", func(t *testing.T) {
		f := setUp(t)
		code, body := post(t, f, `,"maxLength":8,"group":{"sourcePath":"a.json"}`, f.button)
		require.Equal(t, http.StatusOK, code, body)
		require.Equal(t, []int{20, 8, 8, 0}, limits(t, f))
	})

	t.Run("refuses a missing or impossible limit and changes nothing", func(t *testing.T) {
		f := setUp(t)
		for _, rest := range []string{
			``, `,"maxLength":0`, `,"maxLength":100001`, `,"maxLength":1.5`, `,"maxLength":"20"`,
			`,"maxLength":8,"group":{"sourcePath":"a.json"}`,
		} {
			code, body := post(t, f, rest, f.title, f.button)
			require.Equal(t, http.StatusBadRequest, code, rest+body)
		}
		require.Equal(t, []int{20, 0, 0, 0}, limits(t, f))
	})

	t.Run("does not change a string of a protected branch", func(t *testing.T) {
		f := setUp(t)
		_, err := f.scope.Pool.Exec(t.Context(), `
            insert into project_branches (id, organization_id, project_id, name, status, is_protected)
            values ($1, $2, $3, 'main', 'active', true)
            on conflict (project_id, name) where status = 'active' do update set is_protected=true`,
			uuid.NewString(), f.scope.OrganizationID, f.scope.ProjectID)
		require.NoError(t, err)
		code, body := post(t, f, `,"maxLength":8`, f.button)
		require.Equal(t, http.StatusConflict, code, body)
		require.Equal(t, []int{20, 0, 0, 0}, limits(t, f))
	})
}
