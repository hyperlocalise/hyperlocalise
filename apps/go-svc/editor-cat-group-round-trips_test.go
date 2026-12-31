package main

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// A save holds a database connection, so it must not make a trip for each copy of the string.
func TestGroupSaveRoundTripsDoNotGrowWithCopies(t *testing.T) {
	saves := []struct{ name, extra string }{
		{"new translations", `"text":"Membre"`},
		{"replaced translations", `"text":"Adhérent"`},
		{"approved translations", `"text":"Adhérent","approve":true`},
	}
	trips := func(copies int) []int {
		api, scope := editorCatTestAPI(t, "admin")
		file := mustEditorCatSourceFile(t, scope, "a.json")
		var first string
		for n := range copies {
			if id := mustEditorCatKey(t, scope, file, fmt.Sprintf("member.%d", n), "Member"); n == 0 {
				first = id
			}
		}
		pool, statements := testenv.PoolWithConnections(t, 1)
		api.Pool = pool
		var out []int
		for _, save := range saves {
			used := statements.During(func() {
				rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
					`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+first+`",`+save.extra+`,"group":{"sourcePath":"*"}}`)
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
				require.Contains(t, rec.Body.String(), fmt.Sprintf(`"updatedCount":%d`, copies))
			})
			out = append(out, used.RoundTrips)
		}
		return out
	}
	few, many := trips(2), trips(40)
	for i, save := range saves {
		require.Equal(t, few[i], many[i], save.name)
	}
}
