package main

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestProjectPlaceholderPatterns(t *testing.T) {
	api, scope := projectTestAPI(t)
	path := scope.OrgPath("/projects/" + scope.ProjectID + "/placeholder-patterns")

	api.membership = scope.Membership("localization_manager")
	rec := projectRequest(api, scope, path)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"placeholderPatterns":[]}`, rec.Body.String())

	rec = projectMutationRequest(api, scope, http.MethodPut, path, map[string]any{"placeholderPatterns": []string{`%\w+%`, " ", `%\w+%`, `\[\w+\]`}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"placeholderPatterns":["%\\w+%","\\[\\w+\\]"]}`, rec.Body.String())
	rec = projectRequest(api, scope, path)
	require.JSONEq(t, `{"placeholderPatterns":["%\\w+%","\\[\\w+\\]"]}`, rec.Body.String())

	for name, body := range map[string]any{
		"a pattern that is not valid":         map[string]any{"placeholderPatterns": []string{"("}},
		"a pattern that matches empty text":   map[string]any{"placeholderPatterns": []string{"a*"}},
		"a body that leaves the patterns out": map[string]any{},
	} {
		rec = projectMutationRequest(api, scope, http.MethodPut, path, body)
		require.Equal(t, http.StatusBadRequest, rec.Code, name)
	}

	api.membership = scope.Membership("developer")
	rec = projectMutationRequest(api, scope, http.MethodPut, path, map[string]any{"placeholderPatterns": []string{}})
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())

	api.membership = scope.Membership("admin")
	rec = projectMutationRequest(api, scope, http.MethodPut, path, map[string]any{"placeholderPatterns": []string{}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"placeholderPatterns":[]}`, rec.Body.String())
	rec = projectRequest(api, scope, scope.OrgPath("/projects/does-not-exist/placeholder-patterns"))
	require.Equal(t, http.StatusNotFound, rec.Code)
}
