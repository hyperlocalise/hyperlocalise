package main

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func mustSetGlossaryIcon(t *testing.T, scope *testenv.Scope, glossaryID, icon string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `update glossaries set icon=$2::jsonb where id=$1`, glossaryID, icon)
	require.NoError(t, err)
}

func TestUpdateGlossaryIcon(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Legal", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID)
	icon := func(method, path, body, key string) any {
		value := glossaryCall(t, api, scope, method, path, body, 200)[key]
		if rows, ok := value.([]any); ok {
			require.Len(t, rows, 1)
			value = rows[0]
		}
		row := value.(map[string]any)
		require.Contains(t, row, "icon")
		return row["icon"]
	}
	scales := map[string]any{"type": "icon", "name": "scales", "color": "lavender"}
	flower := map[string]any{"type": "emoji", "emoji": "🌸", "color": "blush"}

	require.Nil(t, icon("GET", base, "", "glossary"))
	require.Equal(t, scales, icon("PATCH", base, `{"icon":{"type":"icon","name":"scales","color":"lavender"}}`, "glossary"))
	require.Equal(t, scales, icon("PATCH", base, `{"name":"Legal terms"}`, "glossary"), "another change keeps the icon")
	require.Equal(t, scales, icon("GET", scope.OrgPath("/glossaries"), "", "glossaries"))
	require.Equal(t, flower, icon("PATCH", base, `{"icon":{"type":"emoji","emoji":"🌸","color":"blush"}}`, "glossary"))

	project := setGlossaryProjectLocale(t, scope, "Shop", "en-US")
	mustAttachGlossary(t, scope, project, glossaryID)
	projects := glossaryRows(glossaryCall(t, api, scope, "GET", base+"/projects", "", 200)["projects"])
	require.Equal(t, flower, glossaryRows(projects[0]["glossaries"])[0]["icon"])

	glossaryCall(t, api, scope, "PATCH", base, `{"icon":{"type":"icon","name":"scales","color":"neon"}}`, 400)
	glossaryCall(t, api, scope, "PATCH", base, `{"icon":"scales"}`, 400)
	require.Equal(t, flower, icon("GET", base, "", "glossary"))
	require.Nil(t, icon("PATCH", base, `{"icon":null}`, "glossary"))
	require.Nil(t, icon("GET", base, "", "glossary"))

	// The newest change comes first: reset, flower, rename, scales.
	events := glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history?category=settings", "", 200)["events"])
	require.Len(t, events, 4)
	change := func(event map[string]any) map[string]any { return glossaryRows(event["changes"])[0] }
	require.Equal(t, map[string]any{"field": "icon", "before": flower, "after": nil}, change(events[0]))
	require.Equal(t, map[string]any{"field": "icon", "before": nil, "after": scales}, change(events[3]))
}

func TestGlossaryIconNeedsManager(t *testing.T) {
	api, scope := glossaryTestAPI(t, "translator")
	glossaryID := scope.MustGlossary(t, "", "Legal", "en-US")
	glossaryCall(t, api, scope, "PATCH", scope.OrgPath("/glossaries/"+glossaryID), `{"icon":{"type":"icon","name":"scales","color":"mint"}}`, 403)
}
