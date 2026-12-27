package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func editorCatCommentTextQuery(sourcePath, locale, text string) url.Values {
	filter, _ := json.Marshal(map[string]string{"commentText": text})
	return url.Values{"sourcePath": {sourcePath}, "targetLocale": {locale}, "queueAdvanced": {string(filter)}}
}

func TestEditorCatQueueFindsStringsByCommentText(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	otherFileID := mustEditorCatSourceFile(t, scope, "b.json")
	asked := mustEditorCatKey(t, scope, fileID, "asked", "Refund")
	answered := mustEditorCatKey(t, scope, fileID, "answered", "Title")
	mustEditorCatKey(t, scope, fileID, "quiet", "Refund policy")
	other := mustEditorCatKey(t, scope, otherFileID, "other", "Footer")

	mustEditorCatComment(t, scope, asked, "fr", "comment", "unresolved", "Is the prix per month? 100% sure?")
	mustEditorCatComment(t, scope, asked, "fr", "comment", "unresolved", "The prix is per year")
	rootID := mustEditorCatComment(t, scope, answered, "fr", "comment", "unresolved", "Formal or not?")
	replyID := mustEditorCatComment(t, scope, answered, "fr", "comment", "unresolved", "Đặt it like the PRIX page")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_comments set parent_id=$2 where id=$1`, replyID, rootID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_comments set resolved_at=now() where id=$1`, rootID)
	require.NoError(t, err)
	mustEditorCatComment(t, scope, other, "fr", "comment", "unresolved", "prix again")
	mustEditorCatComment(t, scope, other, "de", "comment", "unresolved", "Nur auf Deutsch")

	find := func(sourcePath, locale, text string) []string {
		t.Helper()
		keys, total := editorCatSearchQueue(t, api, scope, editorCatCommentTextQuery(sourcePath, locale, text).Encode())
		require.Len(t, keys, total)
		return keys
	}
	require.ElementsMatch(t, []string{"asked", "answered"}, find("a.json", "fr", "prix"), "comments and replies, once each")
	require.ElementsMatch(t, []string{"asked", "answered", "other"}, find("*", "fr", "prix"))
	require.Equal(t, []string{"answered"}, find("a.json", "fr", "formal"), "a resolved thread")
	require.Equal(t, []string{"answered"}, find("a.json", "fr", "đặt"), "typed with combining accents, in another case")
	require.Equal(t, []string{"asked"}, find("a.json", "fr", "100%"))
	require.Empty(t, find("a.json", "fr", "1%0"), "% is a character, not a wildcard")
	require.Empty(t, find("a.json", "fr", "refund"), "the string's own text is not a comment")
	require.Empty(t, find("b.json", "fr", "Deutsch"), "a comment belongs to one language")

	combined := editorCatCommentTextQuery("a.json", "fr", "prix")
	combined.Set("search", "refund")
	keys, total := editorCatSearchQueue(t, api, scope, combined.Encode())
	require.Equal(t, []string{"asked"}, keys)
	require.Equal(t, 1, total)
}

func TestEditorCatCommentTextSkipsAddresses(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "asked", "Refund")
	mustEditorCatComment(t, scope, keyID, "fr", "comment", "unresolved",
		"[@Mai](mention:user:0b7c) see ![checkout](/api/orgs/acme/files/file_1) and [our site](https://example.com/pricing)")
	find := func(text string) []string {
		t.Helper()
		keys, _ := editorCatSearchQueue(t, api, scope, editorCatCommentTextQuery("a.json", "fr", text).Encode())
		return keys
	}
	for _, shown := range []string{"@mai", "checkout", "pricing"} {
		require.Equal(t, []string{"asked"}, find(shown), shown)
	}
	for _, hidden := range []string{"acme", "files", "mention:"} {
		require.Empty(t, find(hidden), hidden)
	}
}

func TestEditorCatCommentTextSkipsCommentsShownAsQueries(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	mirrored := mustEditorCatKey(t, scope, fileID, "mirrored", "One")
	legacy := mustEditorCatKey(t, scope, fileID, "legacy", "Two")
	mirroredID := mustEditorCatComment(t, scope, mirrored, "fr", "issue", "unresolved", "Wrong tone")
	mustEditorCatComment(t, scope, legacy, "fr", "issue", "unresolved", "Wrong tone")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into issue_sheet_issues (organization_id, project_id, number, identifier, title, target_locale, translation_key_id, linked_comment_id)
        values ($1, $2, 1, 'WEB-1', 'Wrong tone', 'fr', $3, $4)`,
		scope.OrganizationID, scope.ProjectID, mirrored, mirroredID)
	require.NoError(t, err)

	keys, _ := editorCatSearchQueue(t, api, scope, editorCatCommentTextQuery("a.json", "fr", "wrong tone").Encode())
	require.Equal(t, []string{"legacy"}, keys)
}

func TestEditorCatCommentTextStaysInItsProject(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	_, foreign := editorCatTestAPI(t, "translator")
	for _, own := range []*testenv.Scope{scope, foreign} {
		fileID := mustEditorCatSourceFile(t, own, "a.json")
		mustEditorCatKey(t, own, fileID, "hello", "Hello")
	}
	foreignKey := mustEditorCatKey(t, foreign, mustEditorCatSourceFile(t, foreign, "b.json"), "secret", "Secret")
	mustEditorCatComment(t, foreign, foreignKey, "fr", "comment", "unresolved", "launch date")

	keys, _ := editorCatSearchQueue(t, api, scope, editorCatCommentTextQuery("*", "fr", "launch").Encode())
	require.Empty(t, keys)
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(foreign, "/files/detail/cat/queue?"+editorCatCommentTextQuery("b.json", "fr", "launch").Encode()), "")
	require.NotEqual(t, http.StatusOK, rec.Code)
}
