package main

import (
	"testing"

	"github.com/stretchr/testify/require"
)

// Texts with the number of inline tags that people see in them, in the order of the file.
var editorCatInlineTagTexts = []struct {
	key, source string
	tags        int
}{
	{"plain", "Welcome home", 0},
	{"bold", "<b>Save</b> now", 2},
	{"break", "One<br/>two", 1},
	{"link", `Read <a href="https://example.com/a?b=1" title='x'>the <i>guide</i></a>`, 4},
	{"numbered", "Read <0>the guide</0><1/>", 3},
	{"game", "<color=#f00>Stop</color> <x-tag:y.z\nid=1 />", 3},
	{"quoted", `<img alt="1 < 2"/> <b title='a > b' it's>now</b> <a b="c>`, 3},
	{"formatting", "\x1eHLHTPH_AB12_0\x1fSave\x1eHLHTPH_AB12_1\x1f", 2},
	{"office", "\x1eHLOXPH_6F30_0\x1fSave <b>now</b>\x1eHLOXPH_6330_1\x1f", 4},
	{"markdown", "\x1eHLMDPH_12AB34CD56EF_0\x1f\x1eHLLQPH_12AB_1\x1f\x1eHLUEPH_12_2\x1f\x1eHLADPH_12_3\x1f", 4},
	{"joined", "One\x1eHLJNPH_0_1\x1ftwo", 0},
	{"placeholder", "{name}, %s and %1$d", 0},
	{"comparison", "1 < 2, 3 > 2, a <b, I <3 you >_<", 0},
	{"address", "Ada <ada@example.com> <https://example.com/a>", 0},
	{"empty", "<> </> <!-- note -->", 0},
}

func TestEditorCatQueueFiltersAndSortsByInlineTags(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	var keys, with, without []string
	for i, text := range editorCatInlineTagTexts {
		id := mustEditorCatKey(t, scope, fileID, text.key, text.source)
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set position = $2 where id = $1`, id, i)
		require.NoError(t, err)
		keys = append(keys, text.key)
		if text.tags > 0 {
			with = append(with, text.key)
		} else {
			without = append(without, text.key)
		}
	}

	find := func(sort string, filter map[string]any) []string {
		t.Helper()
		query := editorCatFilterQuery("a.json", "", filter)
		if sort != "" {
			query.Set("queueSort", sort)
		}
		found := editorCatQueueKeysInOrder(t, api, scope, query.Encode())
		query.Set("grouped", "true")
		require.Equal(t, found, editorCatQueueKeysInOrder(t, api, scope, query.Encode()), "merged")
		return found
	}
	require.Equal(t, with, find("", map[string]any{"inlineTags": "with"}))
	require.Equal(t, without, find("", map[string]any{"inlineTags": "without"}))
	require.Equal(t, keys, find("", map[string]any{"inlineTags": "two"}), "a value from a newer version is left out")
	require.Equal(t, with, find("", map[string]any{"match": "any", "inlineTags": "with", "numbers": "only"}))

	// Strings with as many tags keep the order of the file.
	byCount := func(counts ...int) []string {
		var sorted []string
		for _, count := range counts {
			for _, text := range editorCatInlineTagTexts {
				if text.tags == count {
					sorted = append(sorted, text.key)
				}
			}
		}
		return sorted
	}
	require.Equal(t, byCount(4, 3, 2, 1, 0), find("inline_tags_desc", nil))
	require.Equal(t, byCount(0, 1, 2, 3, 4), find("inline_tags_asc", nil))
	require.Equal(t, byCount(4, 3, 2, 1), find("inline_tags_desc", map[string]any{"inlineTags": "with"}))
}
