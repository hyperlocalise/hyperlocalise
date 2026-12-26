package main

import (
	"encoding/json"
	"net/http"
	"reflect"
	"testing"

	"github.com/stretchr/testify/require"
)

type errorBody struct {
	Error   string            `json:"error"`
	Message string            `json:"message"`
	Details map[string]string `json:"details"`
}

func decodeErrorBody(t *testing.T, raw []byte) errorBody {
	t.Helper()
	var body errorBody
	require.NoError(t, json.Unmarshal(raw, &body))
	return body
}

func TestCreateProjectNamesRefusedField(t *testing.T) {
	cases := []struct {
		name    string
		body    string
		field   string
		reason  string
		message string
	}{
		{
			"unknown field", `{"name":"REQ-1","templateId":"tpl-1","memoryIds":["m1"]}`,
			"memoryIds", fieldReasonUnknown, "memoryIds is not a field this request accepts",
		},
		{
			"promoted field of the wrong type", `{"name":42}`,
			"name", fieldReasonType, "name must be a string, not a number",
		},
		{
			"array element of the wrong type", `{"name":"REQ-1","targetLocales":[1]}`,
			"targetLocales.0", fieldReasonType, "targetLocales.0 must be a string, not a number",
		},
		{
			"own field of the wrong type", `{"name":"REQ-1","templateId":true}`,
			"templateId", fieldReasonType, "templateId must be a string, not a boolean",
		},
		{
			"map of the wrong type", `{"name":"REQ-1","customFields":[]}`,
			"customFields", fieldReasonType, "customFields must be an object, not an array",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			store := &fakeResourceStore{}
			w := sendResource(t, resourcePrincipal(writeScopes...), store, http.MethodPost, "/v1/projects", tc.body)
			require.Equal(t, http.StatusBadRequest, w.Code, w.Body.String())
			body := decodeErrorBody(t, w.Body.Bytes())
			require.Equal(t, "invalid_body", body.Error)
			require.Equal(t, tc.message, body.Message)
			require.Equal(t, map[string]string{"field": tc.field, "reason": tc.reason}, body.Details)
			require.Nil(t, store.projectCreate.TemplateID, "the store must not be called")
		})
	}
}

func TestDecodeErrorsWithoutAField(t *testing.T) {
	for _, tc := range []struct{ body, message string }{
		{`[]`, "Request body must be a JSON object"},
		{`"text"`, "Request body must be a JSON object"},
		{`{"name":`, "Request body must be a valid JSON object"},
		{`{name}`, "Request body must be a valid JSON object"},
	} {
		w := sendResource(t, resourcePrincipal(writeScopes...), &fakeResourceStore{}, http.MethodPost, "/v1/projects", tc.body)
		require.Equal(t, http.StatusBadRequest, w.Code, w.Body.String())
		body := decodeErrorBody(t, w.Body.Bytes())
		require.Equal(t, "invalid_body", body.Error)
		require.Equal(t, tc.message, body.Message, tc.body)
		require.Nil(t, body.Details)
	}
}

func TestProjectTemplateNamesRefusedField(t *testing.T) {
	w := sendResource(t, resourcePrincipal(templateManagerScopes...), &fakeResourceStore{}, http.MethodPost,
		"/v1/project-templates", `{"name":"App UI","sourceTextEditable":"yes"}`)
	require.Equal(t, http.StatusBadRequest, w.Code, w.Body.String())
	body := decodeErrorBody(t, w.Body.Bytes())
	require.Equal(t, "sourceTextEditable must be a boolean, not a string", body.Message)
	require.Equal(t, map[string]string{"field": "sourceTextEditable", "reason": fieldReasonType}, body.Details)

	w = sendResource(t, resourcePrincipal(templateManagerScopes...), &fakeResourceStore{}, http.MethodPatch,
		"/v1/project-templates/tpl-1", `{"teamId":5}`)
	require.Equal(t, http.StatusBadRequest, w.Code, w.Body.String())
	body = decodeErrorBody(t, w.Body.Bytes())
	require.Equal(t, "teamId must be a string, not a number", body.Message)
	require.Equal(t, map[string]string{"field": "teamId", "reason": fieldReasonType}, body.Details)
}

func TestNumberThatDoesNotFit(t *testing.T) {
	var dst struct {
		Limit int `json:"limit"`
	}
	field, expected := resolveJSONField(reflect.TypeOf(&dst), "limit")
	require.Equal(t, "limit", field)
	require.Equal(t, "an integer", describeJSONType(expected))
	require.Equal(t, "1.5", jsonValueKind("number 1.5"))
}

func TestFailingTopLevelField(t *testing.T) {
	type nested struct {
		Count int `json:"count"`
	}
	type embedded struct {
		Title string `json:"title"`
	}
	type body struct {
		embedded
		Team   optionalString `json:"team"`
		Nested nested         `json:"nested"`
	}
	dst := reflect.TypeFor[*body]()
	require.Equal(t, "team", failingTopLevelField(dst, []byte(`{"title":"ok","team":5}`)))
	require.Equal(t, "Title", failingTopLevelField(dst, []byte(`{"Title":5}`)), "keys match without case, as encoding/json does")
	require.Equal(t, "nested", failingTopLevelField(dst, []byte(`{"nested":{"count":"x"}}`)))
	require.Empty(t, failingTopLevelField(dst, []byte(`[1]`)))

	field, expected := resolveJSONField(dst, "embedded.title")
	require.Equal(t, "title", field)
	require.Equal(t, "a string", describeJSONType(expected))
	field, _ = resolveJSONField(dst, "nested.count")
	require.Equal(t, "nested.count", field)
}
