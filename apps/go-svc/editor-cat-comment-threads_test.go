package main

import (
	"fmt"
	"net/http"
	"reflect"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNormalizeEditorCatMentionIDs(t *testing.T) {
	first := "11111111-1111-4111-8111-111111111111"
	second := "22222222-2222-4222-8222-222222222222"
	got := normalizeEditorCatMentionIDs([]string{" " + first + " ", "not-a-uuid", first, second, ""})
	if want := []string{first, second}; !reflect.DeepEqual(got, want) {
		t.Fatalf("normalizeEditorCatMentionIDs() = %v, want %v", got, want)
	}

	many := make([]string, 0, editorCatMaxMentions+5)
	for i := 0; i < editorCatMaxMentions+5; i++ {
		many = append(many, "33333333-3333-4333-8333-"+leftPadInt(i, 12))
	}
	if got := normalizeEditorCatMentionIDs(many); len(got) != editorCatMaxMentions {
		t.Fatalf("kept %d mentions, want %d", len(got), editorCatMaxMentions)
	}
}

func leftPadInt(value, width int) string {
	digits := []byte{}
	for value > 0 || len(digits) == 0 {
		digits = append([]byte{byte('0' + value%10)}, digits...)
		value /= 10
	}
	for len(digits) < width {
		digits = append([]byte{'0'}, digits...)
	}
	return string(digits)
}

func TestDecodeEditorCatMentionIDs(t *testing.T) {
	if got := decodeEditorCatMentionIDs(nil); len(got) != 0 || got == nil {
		t.Fatalf("decode(nil) = %#v, want empty slice", got)
	}
	if got := decodeEditorCatMentionIDs([]byte(`["a","b"]`)); !reflect.DeepEqual(got, []string{"a", "b"}) {
		t.Fatalf("decode() = %v", got)
	}
	if got := decodeEditorCatMentionIDs([]byte(`{bad`)); len(got) != 0 {
		t.Fatalf("decode(bad) = %v, want empty", got)
	}
}

func TestThreadRootID(t *testing.T) {
	parent := "root"
	if got := threadRootID(&parent, "reply"); got != "root" {
		t.Fatalf("reply root = %q", got)
	}
	if got := threadRootID(nil, "root"); got != "root" {
		t.Fatalf("root comment root = %q", got)
	}
}

func TestCommentThreadResolveRights(t *testing.T) {
	for _, tc := range []struct {
		role      string
		ownThread bool
		want      int
	}{
		{"translator", true, http.StatusOK},
		{"translator", false, http.StatusForbidden},
		{"developer", false, http.StatusForbidden},
		{"reviewer", false, http.StatusOK},
		{"localization_manager", false, http.StatusOK},
	} {
		t.Run(fmt.Sprintf("%s own=%t", tc.role, tc.ownThread), func(t *testing.T) {
			api, scope := editorCatTestAPI(t, tc.role)
			fileID := mustEditorCatSourceFile(t, scope, "a.json")
			keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
			commentID := mustEditorCatComment(t, scope, keyID, "fr", "comment", "", "Which one?")
			if !tc.ownThread {
				_, err := scope.Pool.Exec(t.Context(), `update project_translation_comments set author_user_id=$2 where id=$1`, commentID, mustSecondUser(t, scope))
				require.NoError(t, err)
			}
			resolved := func() bool {
				var value bool
				require.NoError(t, scope.Pool.QueryRow(t.Context(), `select resolved_at is not null from project_translation_comments where id=$1`, commentID).Scan(&value))
				return value
			}
			rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/comments?sourcePath=a.json&targetLocale=fr"), "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), fmt.Sprintf(`"canResolve":%t`, tc.want == http.StatusOK))

			path := editorCatPathFor(scope, "/files/detail/cat/comments/"+commentID)
			rec = editorCatRequestScope(api, scope, http.MethodPatch, path+"/resolve", "")
			require.Equal(t, tc.want, rec.Code, rec.Body.String())
			require.Equal(t, tc.want == http.StatusOK, resolved())

			_, err := scope.Pool.Exec(t.Context(), `update project_translation_comments set resolved_at=now() where id=$1`, commentID)
			require.NoError(t, err)
			rec = editorCatRequestScope(api, scope, http.MethodPatch, path+"/reopen", "")
			require.Equal(t, tc.want, rec.Code, rec.Body.String())
			require.Equal(t, tc.want != http.StatusOK, resolved())
		})
	}
}

func TestCanResolveCommentUsesTheCommentsLanguage(t *testing.T) {
	me, other, parent := "me", "other", "root"
	// Translates every language, approves only French.
	reviewer := editorCatActor{UserID: me, Role: "reviewer", GrantScope: buildProjectGrantScope("reviewer", []projectGrantEntry{
		{Role: "translator", Locales: []string{"fr-FR", "de-DE"}},
		{Role: "reviewer", Locales: []string{"fr-FR"}},
	})}
	frenchOnly := editorCatActor{UserID: me, Role: "reviewer", GrantScope: buildProjectGrantScope("reviewer", []projectGrantEntry{
		{Role: "reviewer", Locales: []string{"fr-FR"}},
	})}
	for _, tc := range []struct {
		name        string
		actor       editorCatActor
		commentType string
		author      *string
		parent      *string
		locale      string
		want        bool
	}{
		{"approver's language", reviewer, "comment", &other, nil, "fr-FR", true},
		{"another language", reviewer, "comment", &other, nil, "de-DE", false},
		{"own thread", reviewer, "comment", &me, nil, "de-DE", true},
		{"one language only", frenchOnly, "comment", &other, nil, "fr-FR", true},
		{"language not shared", frenchOnly, "comment", &me, nil, "de-DE", false},
		{"reply", reviewer, "comment", &me, &parent, "fr-FR", false},
		{"issue without an author", reviewer, "issue", nil, nil, "de-DE", true},
		{"thread without an author", reviewer, "comment", nil, nil, "de-DE", false},
		{"through a task", editorCatActor{UserID: me, Role: "reviewer", TaskScope: &editorTaskScope{}}, "comment", &me, nil, "fr-FR", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, tc.actor.CanResolveComment(tc.commentType, tc.author, tc.parent, tc.locale))
		})
	}
}
