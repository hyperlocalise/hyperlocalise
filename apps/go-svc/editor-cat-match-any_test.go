package main

import (
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"net/url"
	"testing"

	"github.com/stretchr/testify/require"
)

func editorCatFilterQuery(sourcePath, queueFilter string, filter map[string]any) url.Values {
	raw, _ := json.Marshal(filter)
	values := url.Values{"sourcePath": {sourcePath}, "targetLocale": {"fr"}, "queueAdvanced": {string(raw)}}
	if queueFilter != "" {
		values.Set("queueFilter", queueFilter)
	}
	return values
}

func TestEditorCatQueueMatchesAnyFilter(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keys := map[string]string{}
	for _, key := range []string{"approved", "asked", "commented", "draft", "empty", "hidden", "removed"} {
		keys[key] = mustEditorCatKey(t, scope, fileID, key, "Text of "+key)
		if key != "empty" && key != "hidden" && key != "removed" {
			status := "draft"
			if key == "approved" {
				status = "approved"
			}
			mustEditorCatTranslation(t, scope, keys[key], "fr", "Texte", status)
		}
	}
	mustEditorCatComment(t, scope, keys["commented"], "fr", "comment", "unresolved", "Same as the prix page")
	mustEditorCatComment(t, scope, keys["approved"], "fr", "comment", "unresolved", "Nice")
	mustEditorCatComment(t, scope, keys["asked"], "fr", "issue", "unresolved", "What is this?")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden = true where id = $1`, keys["hidden"])
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set hidden_by_sync_at = now() where id = $1`, keys["removed"])
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set tags = '{legal}' where id = $1`, keys["draft"])
	require.NoError(t, err)
	hiddenFileID := mustEditorCatSourceFile(t, scope, "hidden.json")
	mustEditorCatKey(t, scope, hiddenFileID, "in hidden file", "Text")
	_, err = scope.Pool.Exec(t.Context(), `update repository_source_files set is_hidden = true where id = $1`, hiddenFileID)
	require.NoError(t, err)
	jobID := editorCatGiveTask(t, scope, "fr")
	_, err = scope.Pool.Exec(t.Context(), `delete from translation_job_keys where job_id = $1 and translation_key_id <> all($2::uuid[])`,
		jobID, []string{keys["empty"], keys["draft"], keys["hidden"]})
	require.NoError(t, err)

	for name, tc := range map[string]struct {
		queueFilter, search string
		filter              map[string]any
		want                []string
	}{
		"all is the default":              {queueFilter: "untranslated", filter: map[string]any{"comments": "with"}, want: []string{}},
		"quick filter or a field":         {queueFilter: "untranslated", filter: map[string]any{"match": "any", "comments": "with"}, want: []string{"approved", "asked", "commented", "empty"}},
		"two fields":                      {filter: map[string]any{"match": "any", "includeLabelIds": []string{"legal"}, "approvalStatus": "approved"}, want: []string{"approved", "draft"}},
		"a field and a quick filter":      {filter: map[string]any{"match": "any", "queries": "any", "includeLabelIds": []string{"legal"}}, want: []string{"asked", "draft"}},
		"text in comments":                {queueFilter: "untranslated", filter: map[string]any{"match": "any", "commentText": "prix"}, want: []string{"commented", "empty"}},
		"one filter":                      {queueFilter: "untranslated", filter: map[string]any{"match": "any"}, want: []string{"empty"}},
		"search narrows":                  {queueFilter: "untranslated", search: "comm", filter: map[string]any{"match": "any", "comments": "with"}, want: []string{"commented"}},
		"job narrows":                     {queueFilter: "untranslated", filter: map[string]any{"match": "any", "includeLabelIds": []string{"legal"}, "comments": "with", "jobId": jobID}, want: []string{"draft", "empty"}},
		"hidden adds only hidden strings": {queueFilter: "hidden", filter: map[string]any{"match": "any", "includeLabelIds": []string{"legal"}, "translationStatus": "untranslated"}, want: []string{"draft", "empty", "hidden"}},
		"statuses":                        {filter: map[string]any{"statuses": []string{"untranslated", "reviewed"}}, want: []string{"approved", "empty"}},
		"statuses and a field":            {filter: map[string]any{"statuses": []string{"untranslated", "reviewed"}, "comments": "with"}, want: []string{"approved"}},
		"statuses or a field":             {filter: map[string]any{"match": "any", "statuses": []string{"untranslated", "reviewed"}, "includeLabelIds": []string{"legal"}}, want: []string{"approved", "draft", "empty"}},
		"unknown values are left out":     {queueFilter: "untranslated", filter: map[string]any{"match": "none", "statuses": []string{"skipped", "x"}, "comments": "without"}, want: []string{"empty"}},
	} {
		t.Run(name, func(t *testing.T) {
			for _, sourcePath := range []string{"a.json", "*"} {
				for _, grouped := range []string{"false", "true"} {
					query := editorCatFilterQuery(sourcePath, tc.queueFilter, tc.filter)
					query.Set("grouped", grouped)
					if tc.search != "" {
						query.Set("search", tc.search)
					}
					got, total := editorCatSearchQueue(t, api, scope, query.Encode())
					require.ElementsMatch(t, tc.want, got, "%s grouped=%s", sourcePath, grouped)
					require.Equal(t, len(tc.want), total)
				}
			}
		})
	}
}

// Filters that read the translation read it in another way when any filter may match. One filter on
// its own must keep the same strings either way, in every kind of list.
func TestEditorCatQueueMatchesAnyLikeAllWithOneFilter(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	for _, status := range []string{"draft", "approved", "rejected", ""} {
		id := mustEditorCatKey(t, scope, fileID, "key "+status, "Text of "+status)
		if status != "" {
			mustEditorCatTranslation(t, scope, id, "fr", "Texte", status)
		}
		mustEditorCatTranslation(t, scope, id, "de", "Text", "approved")
	}
	for _, tc := range []struct {
		queueFilter string
		filter      map[string]any
		want        int
	}{
		{"untranslated", nil, 2},
		{"reviewed", nil, 1},
		{"needs_review", nil, 2},
		{"source_changed", nil, 0},
		{"origin", nil, 3},
		{"translated_by", nil, 3},
		{"", map[string]any{"translationStatus": "translated"}, 2},
		{"", map[string]any{"translationStatus": "untranslated"}, 2},
		{"", map[string]any{"approvalStatus": "approved"}, 1},
		{"", map[string]any{"approvalStatus": "not_approved"}, 2},
	} {
		for _, sort := range []string{"file_order", "target_text_asc"} {
			for _, grouped := range []string{"false", "true"} {
				lists := map[string][]string{}
				for _, match := range []string{"all", "any"} {
					filter := map[string]any{"match": match}
					maps.Copy(filter, tc.filter)
					query := editorCatFilterQuery("*", tc.queueFilter, filter)
					query.Set("queueSort", sort)
					query.Set("grouped", grouped)
					keys, total := editorCatSearchQueue(t, api, scope, query.Encode())
					require.Equal(t, tc.want, total, "%v %s", tc, match)
					lists[match] = keys

					next := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue/next-untranslated?"+query.Encode()), "")
					require.Equal(t, http.StatusOK, next.Code, next.Body.String())
				}
				require.Equal(t, lists["all"], lists["any"], "%v", tc)
			}
		}
	}
}

func TestEditorCatQueueSearchesWholeWords(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	for key, text := range map[string]string{
		"cat":     "Our pet",
		"source":  "Feed the CAT, please",
		"longer":  "The catalog",
		"later":   "catalog of one cat",
		"target":  "Pet",
		"accent":  "Le chate\u0301 et le chat",
		"café":    "Common cafe\u0301",
		"overlap": "na-nana na",
		"chinese": "我的猫粮",
	} {
		mustEditorCatKey(t, scope, fileID, key, text)
	}
	target := mustEditorCatKey(t, scope, fileID, "translated", "Animal")
	mustEditorCatTranslation(t, scope, target, "fr", "Un cat noir", "draft")
	other := mustEditorCatKey(t, scope, fileID, "translated longer", "Animal")
	mustEditorCatTranslation(t, scope, other, "fr", "Le catalogue", "draft")

	for search, want := range map[string][]string{
		"cat":     {"cat", "source", "later", "translated"},
		"Catalog": {"longer", "later"},
		"catalo":  {},
		"chat":    {"accent"},
		"caf":     {},
		"café":    {"café"},
		"na":      {"overlap"},
		"the cat": {"source"},
		"pet":     {"cat", "target"},
	} {
		t.Run(search, func(t *testing.T) {
			query := editorCatFilterQuery("a.json", "", map[string]any{"wholeWord": true})
			query.Set("search", search)
			got, total := editorCatSearchQueue(t, api, scope, query.Encode())
			require.ElementsMatch(t, want, got)
			require.Equal(t, len(want), total)
		})
	}

	all := editorCatFilterQuery("a.json", "", map[string]any{"wholeWord": true})
	_, total := editorCatSearchQueue(t, api, scope, all.Encode())
	require.Equal(t, 11, total, "without a search it leaves nothing out")
	either := editorCatFilterQuery("a.json", "untranslated", map[string]any{"wholeWord": true, "match": "any", "includeLabelIds": []string{"x"}})
	either.Set("search", "cat")
	got, _ := editorCatSearchQueue(t, api, scope, either.Encode())
	require.ElementsMatch(t, []string{"cat", "source", "later"}, got, "beside other filters")
}

// A word in more strings than the trigram probe reads is searched in another way, which must apply
// the same rule.
func TestEditorCatQueueSearchesACommonWholeWord(t *testing.T) {
	const count = editorCatSearchProbeLimit + 50
	api, scope := editorCatTestAPI(t, "admin")
	first, _ := seedEditorCatCommonWord(t, scope, count)
	mustEditorCatKey(t, scope, first, "z.uncommon", "Uncommonly good")
	query := editorCatFilterQuery("*", "", map[string]any{"wholeWord": true})
	query.Set("search", "common")
	query.Set("limit", "1")
	_, total := editorCatSearchQueue(t, api, scope, query.Encode())
	require.Equal(t, 2*count, total)
	query.Set("search", "commo")
	_, total = editorCatSearchQueue(t, api, scope, query.Encode())
	require.Zero(t, total)
}

func TestEditorCatWholeFileMatchesAnyFilter(t *testing.T) {
	approved := editorCatWholeFileSubject{hasTarget: true, status: "approved"}
	for i, tc := range []struct {
		filter editorCatAdvancedFilter
		want   bool
	}{
		{editorCatAdvancedFilter{ApprovalStatus: "approved", Comments: "with"}, false},
		{editorCatAdvancedFilter{Match: "any", ApprovalStatus: "approved", Comments: "with"}, true},
		{editorCatAdvancedFilter{Match: "any", ApprovalStatus: "not_approved", Comments: "with"}, false},
		{editorCatAdvancedFilter{Match: "any", ApprovalStatus: "approved", JobID: "job"}, false},
	} {
		require.Equal(t, tc.want, editorCatWholeFileMatchesAdvanced(approved, &tc.filter), fmt.Sprint(i))
	}
}
