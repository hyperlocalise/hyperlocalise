package main

import (
	"fmt"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestEditorCatQueueFiltersByMemoryMatch(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	fileJob := mustProjectJob(t, scope, projectJobSeed{jobType: "file"})
	keyJob := mustProjectJob(t, scope, projectJobSeed{jobType: "keys"})
	keys := map[string]string{}
	key := func(name string) string {
		keys[name] = mustEditorCatKey(t, scope, fileID, name, "Text of "+name)
		return keys[name]
	}
	at := time.Now().Add(-time.Hour)
	fill := func(name string, score int) {
		t.Helper()
		mustHowRevision(t, scope, key(name), "Mémoire", "memory", fileJob, "job", at)
		mustHowExec(t, scope, `insert into file_translation_segments (job_id, locale, key, status, origin, tm_score)
            values ($1, 'fr', $2, 'accepted', 'memory', $3)`, fileJob, name, score)
	}
	later := func(name, text, origin, job, actor string) {
		t.Helper()
		mustHowRevision(t, scope, keys[name], text, origin, job, actor, at.Add(time.Minute))
	}
	fill("context", 101)
	fill("exact", 100)
	fill("close", 85)
	fill("similar", 84)
	fill("approved", 90)
	later("approved", "Mémoire", "memory", fileJob, "user")
	fill("edited", 91)
	later("edited", "Mieux", "human", "", "user")
	fill("emptied", 92)
	later("emptied", "", "human", "", "user")
	fill("translated again", 93)
	later("translated again", "Machine", "machine", fileJob, "job")
	fill("imported since", 94)
	later("imported since", "Importé", "unknown", "", "system")
	mustHowRevision(t, scope, keys["imported since"], "Corrigé", "human", "", "user", at.Add(2*time.Minute))
	// A job on chosen strings keeps its score with the string.
	mustHowRevision(t, scope, key("chosen"), "Mémoire", "memory", keyJob, "job", at)
	mustHowKeyInput(t, scope, keyJob, keys["chosen"], `{"memoryMatchScore":88}`)
	// Jobs did not always keep the score.
	mustHowRevision(t, scope, key("no score"), "Mémoire", "memory", keyJob, "job", at)
	mustHowRevision(t, scope, key("typed"), "Écrit", "human", "", "user", at)
	key("empty")
	all := []string{"context", "exact", "close", "similar", "approved", "edited", "emptied", "translated again", "imported since", "chosen", "no score", "typed", "empty"}

	for name, tc := range map[string]struct {
		queueFilter, search, locale string
		filter                      map[string]any
		want                        []string
	}{
		"a band, both ends included": {filter: map[string]any{"memoryMatchFrom": 85, "memoryMatchTo": 94}, want: []string{"close", "approved", "edited", "chosen"}},
		"in context only":            {filter: map[string]any{"memoryMatchFrom": 101, "memoryMatchTo": 101}, want: []string{"context"}},
		"from a score up":            {filter: map[string]any{"memoryMatchFrom": 91}, want: []string{"context", "exact", "edited"}},
		"up to a score":              {filter: map[string]any{"memoryMatchTo": 85}, want: []string{"close", "similar"}},
		"nobody edited them":         {queueFilter: "origin", filter: map[string]any{"memoryMatchFrom": 85, "memoryMatchTo": 94, "origin": "memory"}, want: []string{"close", "approved", "chosen"}},
		"with a search":              {search: "Text of e", filter: map[string]any{"memoryMatchFrom": 50}, want: []string{"exact", "edited"}},
		"any filter":                 {filter: map[string]any{"match": "any", "memoryMatchFrom": 100, "translationStatus": "untranslated"}, want: []string{"context", "exact", "emptied", "empty"}},
		"another language":           {locale: "de", filter: map[string]any{"memoryMatchFrom": 50}, want: []string{}},
		"no such scores":             {filter: map[string]any{"memoryMatchFrom": -1, "memoryMatchTo": 102}, want: all},
	} {
		t.Run(name, func(t *testing.T) {
			query := editorCatFilterQuery("a.json", tc.queueFilter, tc.filter)
			query.Set("limit", "100")
			if tc.search != "" {
				query.Set("search", tc.search)
			}
			if tc.locale != "" {
				query.Set("targetLocale", tc.locale)
			}
			found, total := editorCatSearchQueue(t, api, scope, query.Encode())
			require.ElementsMatch(t, tc.want, found)
			require.Equal(t, len(tc.want), total)
		})
	}

	how := editorCatHow(t, api, scope, "a.json", keys["chosen"])
	require.Equal(t, 88, *how.MemoryMatchPercent)
	require.False(t, how.Saved, "no model was given anything")
	require.Nil(t, editorCatHow(t, api, scope, "a.json", keys["no score"]).MemoryMatchPercent)
}

// A page read after a string looks only at the strings that follow it.
func TestEditorCatQueuePagesByMemoryMatch(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	job := mustProjectJob(t, scope, projectJobSeed{jobType: "keys"})
	for i := range 6 {
		keyID := mustEditorCatKey(t, scope, fileID, fmt.Sprintf("key %d", i), "Text")
		mustHowRevision(t, scope, keyID, "Mémoire", "memory", job, "job", time.Now())
		mustHowKeyInput(t, scope, job, keyID, fmt.Sprintf(`{"memoryMatchScore":%d}`, 80+i%2))
	}
	query := editorCatFilterQuery("a.json", "", map[string]any{"memoryMatchFrom": 81, "memoryMatchTo": 81})
	query.Set("queueSort", "file_order")
	query.Set("limit", "2")
	found, total := editorCatSearchQueue(t, api, scope, query.Encode())
	require.Len(t, found, 2)
	require.Equal(t, 3, total)
}
