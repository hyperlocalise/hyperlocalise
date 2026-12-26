package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func readNextUntranslated(t *testing.T, api *editorCatAPI, scope *testenv.Scope, query string) *editorCatNextUntranslated {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue/next-untranslated?targetLocale=fr&"+query), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		NextUntranslated *editorCatNextUntranslated `json:"nextUntranslated"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.NextUntranslated
}

func TestEditorCatNextUntranslatedSkipsTranslatedAndHiddenStrings(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	ids := make([]string, 6)
	for i := range ids {
		ids[i] = mustEditorCatKey(t, scope, file, fmt.Sprintf("key.%d", i), fmt.Sprintf("Text %d", i))
	}
	mustEditorCatTranslation(t, scope, ids[1], "fr", "Texte 1", "approved")
	mustEditorCatTranslation(t, scope, ids[3], "fr", "  ", "draft")
	mustEditorCatTranslation(t, scope, ids[4], "de", "Text 4", "approved")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, ids[2])
	require.NoError(t, err)

	require.Equal(t, &editorCatNextUntranslated{ids[0], 0}, readNextUntranslated(t, api, scope, "sourcePath=a.json"))
	require.Equal(t, &editorCatNextUntranslated{ids[3], 3}, readNextUntranslated(t, api, scope, "sourcePath=a.json&offset=1"),
		"a blank translation is none, and a hidden string keeps its place in the count")
	require.Equal(t, &editorCatNextUntranslated{ids[4], 4}, readNextUntranslated(t, api, scope, "sourcePath=a.json&offset=4"),
		"another language's translation does not count")
	require.Nil(t, readNextUntranslated(t, api, scope, "sourcePath=a.json&offset=6"))
	require.Nil(t, readNextUntranslated(t, api, scope, "sourcePath=a.json&queueFilter=reviewed"))
	require.Nil(t, readNextUntranslated(t, api, scope, "sourcePath=a.json&queueFilter=hidden"))
}

// The position must be the offset at which the queue itself lists the string, whatever its
// order, search, file scope or grouping.
func TestEditorCatNextUntranslatedPositionMatchesTheQueue(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileA := mustEditorCatSourceFile(t, scope, "a.json")
	fileB := mustEditorCatSourceFile(t, scope, "b.json")
	for i, file := range []string{fileA, fileB, fileA, fileB, fileA, fileB, fileA, fileB} {
		// Texts repeat across the files, so grouping merges them.
		id := mustEditorCatKey(t, scope, file, fmt.Sprintf("key.%d", 9-i), "Text "+string("abcd"[i/2])+string("xyz"[:i%3]))
		if i != 2 && i != 5 {
			mustEditorCatTranslation(t, scope, id, "fr", "Texte", "approved")
		}
		same := mustEditorCatKey(t, scope, file, fmt.Sprintf("same.%d", i), "Same")
		if i != 6 {
			mustEditorCatTranslation(t, scope, same, "fr", "Pareil", "draft")
		}
	}

	for _, scopeQuery := range []string{"sourcePath=a.json", "sourcePath=*", "sourcePath=*&sourcePaths=b.json", "sourcePath=*&search=Text", "sourcePath=*&queueFilter=untranslated"} {
		for _, sort := range []string{"file_order", "file_order_desc", "untranslated_first", "key_desc", "source_length_asc", "source_text_desc", "target_text_asc", "target_length_desc", "updated_desc", "created_asc", "qa_issues_desc"} {
			for _, grouped := range []string{"", "&grouped=true"} {
				query := scopeQuery + "&queueSort=" + sort + grouped
				rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?targetLocale=fr&"+query), "")
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
				var body struct {
					ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
				}
				require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
				segments := body.ContentEditorQueue.Segments
				require.NotEmpty(t, segments, query)
				for offset := range len(segments) + 1 {
					var want *editorCatNextUntranslated
					for i := offset; i < len(segments) && want == nil; i++ {
						segment := segments[i]
						untranslated := segment.TargetStatus != nil && *segment.TargetStatus == "untranslated"
						if segment.GroupStatus != nil {
							untranslated = *segment.GroupStatus == "pending"
						}
						if untranslated {
							want = &editorCatNextUntranslated{segment.ExternalStringID, i}
						}
					}
					require.Equal(t, want, readNextUntranslated(t, api, scope, fmt.Sprintf("%s&offset=%d", query, offset)), "%s offset %d", query, offset)
				}
			}
		}
	}
}

func TestEditorCatNextUntranslatedOfAWholeFileIsNone(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	mustEditorCatSourceFile(t, scope, "hero.png")
	mustEditorCatSourceFile(t, scope, "legacy.docx")
	require.Nil(t, readNextUntranslated(t, api, scope, "sourcePath=hero.png"))
	require.Nil(t, readNextUntranslated(t, api, scope, "sourcePath=legacy.docx"))
}
