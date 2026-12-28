package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"reflect"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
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
	for i := range editorCatMaxMentions + 5 {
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

// stringCommentFixture is a workspace admin who comments on French strings, and the people who hear
// about it.
type stringCommentFixture struct{ taskFixture }

func newStringCommentFixture(t *testing.T) stringCommentFixture {
	t.Helper()
	f := stringCommentFixture{newTaskFixture(t, "admin")}
	mustSetProjectTeam(t, f.scope, f.scope.ProjectID, f.scope.MustTeam(t, "comments", "Comments", "member"))
	return f
}

// member adds someone who can open the project.
func (f stringCommentFixture) member(t *testing.T) string {
	t.Helper()
	id := f.mustOtherMember(t)
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into team_memberships (team_id, user_id, role)
        select team_id, $2, 'member' from projects where id=$1`, f.scope.ProjectID, id)
	require.NoError(t, err)
	return id
}

// freelancer adds someone in a vendor team, who reaches strings only through their open tasks.
func (f stringCommentFixture) freelancer(t *testing.T) string {
	t.Helper()
	id := f.mustOtherMember(t)
	mustVendorTeam(t, f.scope, id)
	return id
}

// translatedBy gives the fixture's string a French translation that the person wrote.
func (f stringCommentFixture) translatedBy(t *testing.T, userID string) {
	t.Helper()
	id := mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "needs_review")
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into project_translation_revisions (
            organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
            provenance, actor_kind, actor_user_id
        ) values ($1, $2, $3, $4, 'fr', 'Bonjour', 'needs_review', 'manual', 'user', $5)`,
		f.scope.OrganizationID, f.scope.ProjectID, id, f.keyID, userID)
	require.NoError(t, err)
}

// comment posts one as the admin and returns its id. extra is more JSON fields, after a comma.
func (f stringCommentFixture) comment(t *testing.T, extra string) string {
	t.Helper()
	rec := f.cat(http.MethodPost, "/comments", `{"sourcePath":"`+f.path+`","targetLocale":"fr","externalStringId":"`+f.keyID+`","text":"Is this formal?"`+extra+`}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Comment editorCatComment `json:"comment"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Comment.ExternalCommentID
}

type stringCommentNotice struct {
	Recipient, Type, JobID string
	AboutComment           bool
}

// notices lists who was told about a comment, and what their notification is about.
func (f stringCommentFixture) notices(t *testing.T, commentID string) []stringCommentNotice {
	t.Helper()
	rows, err := f.scope.Pool.Query(t.Context(), `
        select recipient_user_id::text, type, coalesce(job_id, ''), translation_comment_id is not null
        from issue_notifications where organization_id=$1 and payload->>'commentId'=$2`, f.scope.OrganizationID, commentID)
	require.NoError(t, err)
	notices, err := pgx.CollectRows(rows, pgx.RowToStructByPos[stringCommentNotice])
	require.NoError(t, err)
	return notices
}

func TestStringCommentTellsThePersonWhoWorksOnTheString(t *testing.T) {
	t.Run("its last translator, nobody else, and once when they are mentioned too", func(t *testing.T) {
		f := newStringCommentFixture(t)
		translator, reviewer := f.member(t), f.member(t)
		f.translatedBy(t, translator)
		f.mustTask(t, taskSeed{owner: &reviewer})
		require.Equal(t, []stringCommentNotice{{translator, "comment", "", true}}, f.notices(t, f.comment(t, "")))
		require.Equal(t, []stringCommentNotice{{translator, "mentioned", "", true}},
			f.notices(t, f.comment(t, `,"mentionedUserIds":["`+translator+`"]`)))
		require.ElementsMatch(t, []stringCommentNotice{{translator, "comment", "", true}, {reviewer, "mentioned", "", true}},
			f.notices(t, f.comment(t, `,"mentionedUserIds":["`+reviewer+`"]`)))
	})

	t.Run("and tells them how the thread goes on", func(t *testing.T) {
		f := newStringCommentFixture(t)
		translator := f.member(t)
		before := f.comment(t, "")
		f.translatedBy(t, translator)
		root := f.comment(t, "")
		require.Equal(t, []stringCommentNotice{{translator, "comment", "", true}},
			f.notices(t, f.comment(t, `,"parentCommentId":"`+root+`"`)))
		require.Empty(t, f.notices(t, f.comment(t, `,"parentCommentId":"`+before+`"`)), "a thread they were never told about")
	})

	t.Run("or the owner of an open task on it, when there is no translator to tell", func(t *testing.T) {
		f := newStringCommentFixture(t)
		first, second, other := f.member(t), f.member(t), f.member(t)
		f.mustTask(t, taskSeed{owner: &other, locales: `["de"]`})
		f.mustTask(t, taskSeed{owner: &other, status: "succeeded"})
		f.mustTask(t, taskSeed{owner: &other, storedFileID: f.otherStoredFile})
		require.Empty(t, f.notices(t, f.comment(t, "")), "no open French task on this file")

		f.mustTask(t, taskSeed{owner: &first})
		f.mustTask(t, taskSeed{owner: &second})
		require.Equal(t, []stringCommentNotice{{first, "comment", "", true}}, f.notices(t, f.comment(t, "")))
		// The admin wrote the text, so there is still nobody else to tell.
		f.translatedBy(t, f.scope.UserID)
		require.Len(t, f.notices(t, f.comment(t, "")), 1)
		require.Equal(t, []stringCommentNotice{{other, "mentioned", "", true}},
			f.notices(t, f.comment(t, `,"mentionedUserIds":["`+other+`"]`)), "a comment to someone goes to them only")
	})

	t.Run("a freelancer hears through their open task, and not once it is done", func(t *testing.T) {
		f := newStringCommentFixture(t)
		freelancer := f.freelancer(t)
		f.translatedBy(t, freelancer)
		require.Empty(t, f.notices(t, f.comment(t, "")), "no task to open the string from")

		task := f.mustTask(t, taskSeed{owner: &freelancer})
		root := f.comment(t, "")
		require.Equal(t, []stringCommentNotice{{freelancer, "comment", task, false}}, f.notices(t, root))
		reply := `,"parentCommentId":"` + root + `"`
		require.Equal(t, []stringCommentNotice{{freelancer, "comment", task, false}}, f.notices(t, f.comment(t, reply)))

		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set status='succeeded' where id=$1`, task)
		require.NoError(t, err)
		require.Empty(t, f.notices(t, f.comment(t, reply)))
	})

	t.Run("everyone on the project, with the freelancer who has the string", func(t *testing.T) {
		f := newStringCommentFixture(t)
		member, freelancer, idle := f.member(t), f.freelancer(t), f.freelancer(t)
		task := f.mustTask(t, taskSeed{owner: &freelancer})
		root := f.comment(t, `,"text":"[@Everyone](mention:everyone) formal?"`)
		require.ElementsMatch(t, []stringCommentNotice{{member, "mentioned", "", true}, {freelancer, "mentioned", task, false}}, f.notices(t, root))
		require.NotContains(t, f.notices(t, root), idle)
		require.Empty(t, f.notices(t, f.comment(t, `,"parentCommentId":"`+root+`"`)), "they don't follow the thread")
	})

	t.Run("a team it mentions, and not the whole project", func(t *testing.T) {
		f := newStringCommentFixture(t)
		reviewer, other := f.member(t), f.member(t)
		f.mustTask(t, taskSeed{owner: &other})
		team := f.scope.MustTeam(t, "reviewers", "Reviewers", "")
		_, err := f.scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member')`, team, reviewer)
		require.NoError(t, err)
		require.Equal(t, []stringCommentNotice{{reviewer, "mentioned", "", true}},
			f.notices(t, f.comment(t, `,"text":"[@Reviewers](mention:team:`+team+`)"`)))
	})

	t.Run("nobody who has left the workspace", func(t *testing.T) {
		f := newStringCommentFixture(t)
		freelancer := f.freelancer(t)
		f.mustTask(t, taskSeed{owner: &freelancer})
		_, err := f.scope.Pool.Exec(t.Context(), `delete from organization_memberships where user_id=$1`, freelancer)
		require.NoError(t, err)
		require.Empty(t, f.notices(t, f.comment(t, "")))
	})

	t.Run("a string sent back has one notification, and its thread goes on", func(t *testing.T) {
		f := newStringCommentFixture(t)
		translator := f.member(t)
		f.translatedBy(t, translator)
		rec := f.cat(http.MethodPost, "/segments/"+f.keyID+"/send-back", `{"sourcePath":"`+f.path+`","targetLocale":"fr","reason":"Too formal"}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Comment editorCatComment `json:"comment"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		reason := body.Comment.ExternalCommentID
		require.Equal(t, []stringCommentNotice{{translator, "sent_back", "", true}}, f.notices(t, reason))
		require.Equal(t, []stringCommentNotice{{translator, "comment", "", true}},
			f.notices(t, f.comment(t, `,"parentCommentId":"`+reason+`"`)))
	})
}

// as returns the fixture with the requests made by someone else.
func (f stringCommentFixture) as(userID, role string) stringCommentFixture {
	scope := *f.scope
	scope.UserID, scope.WorkOSUserID, scope.WorkOSMembershipID = userID, "user_"+userID, "om_"+userID
	f.scope = &scope
	f.editor = &editorCatAPI{Pool: scope.Pool, membership: scope.Membership(role)}
	return f
}

func (f stringCommentFixture) place() string {
	return "?sourcePath=" + url.QueryEscape(f.path) + "&targetLocale=fr"
}

func (f stringCommentFixture) follow(t *testing.T, method, commentID string) {
	t.Helper()
	rec := f.cat(method, "/comments/"+commentID+"/follow"+f.place(), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, fmt.Sprintf(`{"following":%t}`, method == http.MethodPut), rec.Body.String())
}

// follows lists the threads the person making the requests follows on the fixture's string.
func (f stringCommentFixture) follows(t *testing.T) []string {
	t.Helper()
	rec := f.cat(http.MethodGet, "/segments/"+f.keyID+"/comments/following"+f.place(), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		FollowedCommentIDs []string `json:"followedCommentIds"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.NotNil(t, body.FollowedCommentIDs)
	return body.FollowedCommentIDs
}

func (f stringCommentFixture) resolve(t *testing.T, commentID, action string) {
	t.Helper()
	rec := f.cat(http.MethodPatch, "/comments/"+commentID+"/"+action, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestFollowStringCommentThread(t *testing.T) {
	replyTo := func(root string) string { return `,"parentCommentId":"` + root + `"` }

	t.Run("someone who never wrote in it hears of replies until they leave", func(t *testing.T) {
		f := newStringCommentFixture(t)
		reader := f.member(t)
		root, other := f.comment(t, ""), f.comment(t, "")
		asReader := f.as(reader, "member")
		require.Empty(t, asReader.follows(t))
		require.Empty(t, f.notices(t, f.comment(t, replyTo(root))))

		asReader.follow(t, http.MethodPut, root)
		asReader.follow(t, http.MethodPut, root)
		require.Equal(t, []string{root}, asReader.follows(t))
		require.Equal(t, []stringCommentNotice{{reader, "comment", "", true}}, f.notices(t, f.comment(t, replyTo(root))))
		require.Empty(t, f.notices(t, f.comment(t, replyTo(other))), "another thread of the string")

		asReader.follow(t, http.MethodDelete, root)
		require.Empty(t, asReader.follows(t))
		require.Empty(t, f.notices(t, f.comment(t, replyTo(root))))
	})

	t.Run("whoever wrote in it or was mentioned follows, may leave, and is back once they write", func(t *testing.T) {
		f := newStringCommentFixture(t)
		writer, mentioned := f.member(t), f.member(t)
		root := f.comment(t, `,"mentionedUserIds":["`+mentioned+`"]`)
		asWriter, asMentioned := f.as(writer, "translator"), f.as(mentioned, "translator")
		asWriter.comment(t, replyTo(root))
		require.Equal(t, []string{root}, f.follows(t))
		require.Equal(t, []string{root}, asWriter.follows(t))
		require.Equal(t, []string{root}, asMentioned.follows(t))

		asWriter.follow(t, http.MethodDelete, root)
		asMentioned.follow(t, http.MethodDelete, root)
		require.Empty(t, f.notices(t, f.comment(t, replyTo(root))))
		require.Equal(t, []stringCommentNotice{{mentioned, "mentioned", "", true}},
			f.notices(t, f.comment(t, replyTo(root)+`,"mentionedUserIds":["`+mentioned+`"]`)), "a mention by name always arrives")
		require.Empty(t, asMentioned.follows(t))

		asWriter.comment(t, replyTo(root))
		require.Equal(t, []string{root}, asWriter.follows(t))
		require.Equal(t, []stringCommentNotice{{writer, "comment", "", true}}, f.notices(t, f.comment(t, replyTo(root))))
	})

	t.Run("the string's translator follows a thread they were told about, and may leave it", func(t *testing.T) {
		f := newStringCommentFixture(t)
		translator := f.member(t)
		f.comment(t, "")
		f.translatedBy(t, translator)
		root := f.comment(t, "")
		asTranslator := f.as(translator, "translator")
		require.Equal(t, []string{root}, asTranslator.follows(t))
		asTranslator.follow(t, http.MethodDelete, root)
		require.Empty(t, asTranslator.follows(t))
		require.Empty(t, f.notices(t, f.comment(t, replyTo(root))))
	})

	t.Run("followers hear once each time it is resolved", func(t *testing.T) {
		f := newStringCommentFixture(t)
		writer, follower, left := f.member(t), f.member(t), f.member(t)
		root := f.comment(t, "")
		f.as(writer, "translator").comment(t, replyTo(root))
		f.as(follower, "member").follow(t, http.MethodPut, root)
		f.as(left, "translator").comment(t, replyTo(root))
		f.as(left, "translator").follow(t, http.MethodDelete, root)

		want := []stringCommentNotice{{writer, "comment_resolved", "", true}, {follower, "comment_resolved", "", true}}
		f.resolve(t, root, "resolve")
		require.ElementsMatch(t, want, f.notices(t, root))
		var sourcePath, excerpt, title string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            select payload->>'sourcePath', payload->>'commentExcerpt', payload->>'issueTitle'
            from issue_notifications where type='comment_resolved' and recipient_user_id=$1`, follower).Scan(&sourcePath, &excerpt, &title))
		require.Equal(t, []string{f.path, "Is this formal?"}, []string{sourcePath, excerpt})
		require.NotEmpty(t, title)

		unread := func() (count int) {
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
                select count(*) from issue_notifications where type='comment_resolved' and organization_id=$1 and read_at is null`,
				f.scope.OrganizationID).Scan(&count))
			return count
		}
		_, err := f.scope.Pool.Exec(t.Context(), `update issue_notifications set read_at=now() where organization_id=$1`, f.scope.OrganizationID)
		require.NoError(t, err)
		f.resolve(t, root, "resolve")
		require.Zero(t, unread(), "it was resolved already")
		f.resolve(t, root, "reopen")
		require.Zero(t, unread())
		f.resolve(t, root, "resolve")
		require.Equal(t, 2, unread())
		require.ElementsMatch(t, want, f.notices(t, root))
	})

	t.Run("a freelancer follows through their open task, and hears nothing once it is done", func(t *testing.T) {
		f := newStringCommentFixture(t)
		f.translatedBy(t, f.scope.UserID)
		freelancer := f.freelancer(t)
		root := f.comment(t, "")
		task := f.mustTask(t, taskSeed{owner: &freelancer})
		asFreelancer := f.as(freelancer, "translator")
		require.Empty(t, asFreelancer.follows(t))
		asFreelancer.follow(t, http.MethodPut, root)
		require.Equal(t, []string{root}, asFreelancer.follows(t))
		require.Equal(t, []stringCommentNotice{{freelancer, "comment", task, false}}, f.notices(t, f.comment(t, replyTo(root))))

		german := "?sourcePath=" + url.QueryEscape(f.path) + "&targetLocale=de"
		require.Equal(t, http.StatusForbidden, asFreelancer.cat(http.MethodPut, "/comments/"+root+"/follow"+german, "").Code)

		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set status='succeeded' where id=$1`, task)
		require.NoError(t, err)
		require.Empty(t, f.notices(t, f.comment(t, replyTo(root))))
		require.NotEqual(t, http.StatusOK, asFreelancer.cat(http.MethodPut, "/comments/"+root+"/follow"+f.place(), "").Code)
	})

	t.Run("only a thread of the open file and language can be followed", func(t *testing.T) {
		f := newStringCommentFixture(t)
		root := f.comment(t, "")
		reply := f.comment(t, replyTo(root))
		for name, path := range map[string]string{
			"a reply":          "/comments/" + reply + "/follow" + f.place(),
			"another language": "/comments/" + root + "/follow?sourcePath=" + url.QueryEscape(f.path) + "&targetLocale=de",
			"another file":     "/comments/" + root + "/follow?sourcePath=" + url.QueryEscape(f.otherPath) + "&targetLocale=fr",
			"no comment":       "/comments/" + uuid.NewString() + "/follow" + f.place(),
		} {
			require.Equal(t, http.StatusNotFound, f.cat(http.MethodPut, path, "").Code, name)
		}
	})
}

func TestEditComment(t *testing.T) {
	for _, tc := range []struct {
		role string
		own  bool
		want int
	}{
		{"translator", true, http.StatusOK},
		{"translator", false, http.StatusForbidden},
		{"localization_manager", false, http.StatusForbidden},
	} {
		t.Run(fmt.Sprintf("%s own=%t", tc.role, tc.own), func(t *testing.T) {
			api, scope := editorCatTestAPI(t, tc.role)
			keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hello", "Hello")
			commentID := mustEditorCatComment(t, scope, keyID, "fr", "comment", "", "Which one?")
			if !tc.own {
				_, err := scope.Pool.Exec(t.Context(), `update project_translation_comments set author_user_id=$2 where id=$1`, commentID, mustSecondUser(t, scope))
				require.NoError(t, err)
			}
			list := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/comments?sourcePath=a.json&targetLocale=fr"), "")
			require.Contains(t, list.Body.String(), fmt.Sprintf(`"canEdit":%t`, tc.want == http.StatusOK))
			require.Contains(t, list.Body.String(), `"editedAt":null`)

			path := editorCatPathFor(scope, "/files/detail/cat/comments/"+commentID+"?sourcePath=a.json&targetLocale=fr")
			rec := editorCatRequestScope(api, scope, http.MethodPatch, path, `{"text":" Which menu? "}`)
			require.Equal(t, tc.want, rec.Code, rec.Body.String())
			var text string
			var edited bool
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text, edited_at is not null from project_translation_comments where id=$1`, commentID).Scan(&text, &edited))
			require.Equal(t, tc.want == http.StatusOK, edited)
			if tc.want != http.StatusOK {
				require.Equal(t, "Which one?", text)
				return
			}
			require.Equal(t, "Which menu?", text)
			require.Contains(t, rec.Body.String(), `"text":"Which menu?"`)
			require.NotContains(t, rec.Body.String(), `"editedAt":null`)
		})
	}
}

func TestEditCommentRefusals(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	mustEditorCatSourceFile(t, scope, "b.json")
	keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hello", "Hello")
	commentID := mustEditorCatComment(t, scope, keyID, "fr", "comment", "", "Which one?")
	issueID := mustEditorCatComment(t, scope, keyID, "fr", "issue", "unresolved", "Wrong word")
	path := func(id, sourcePath, locale string) string {
		return editorCatPathFor(scope, "/files/detail/cat/comments/"+id+"?sourcePath="+sourcePath+"&targetLocale="+locale)
	}
	for name, tc := range map[string]struct {
		path, body string
		want       int
	}{
		"empty text":       {path(commentID, "a.json", "fr"), `{"text":"  "}`, http.StatusBadRequest},
		"too long":         {path(commentID, "a.json", "fr"), `{"text":"` + strings.Repeat("a", 16385) + `"}`, http.StatusBadRequest},
		"another file":     {path(commentID, "b.json", "fr"), `{"text":"New"}`, http.StatusNotFound},
		"another language": {path(commentID, "a.json", "de"), `{"text":"New"}`, http.StatusNotFound},
		"an issue":         {path(issueID, "a.json", "fr"), `{"text":"New"}`, http.StatusForbidden},
	} {
		t.Run(name, func(t *testing.T) {
			rec := editorCatRequestScope(api, scope, http.MethodPatch, tc.path, tc.body)
			require.Equal(t, tc.want, rec.Code, rec.Body.String())
		})
	}
}

func TestEditCommentTellsOnlyNewlyMentioned(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hello", "Hello")
	commentID := mustEditorCatComment(t, scope, keyID, "fr", "comment", "", "Which one?")
	mentioned := addGlossaryTestMember(t, scope, "admin")
	path := editorCatPathFor(scope, "/files/detail/cat/comments/"+commentID+"?sourcePath=a.json&targetLocale=fr")
	told := func() int {
		var count int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from issue_notifications where payload->>'commentId'=$1`, commentID).Scan(&count))
		return count
	}
	edit := func(text string, ids ...string) {
		body, err := json.Marshal(map[string]any{"text": text, "mentionedUserIds": ids})
		require.NoError(t, err)
		rec := editorCatRequestScope(api, scope, http.MethodPatch, path, string(body))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	}
	edit("Which menu?")
	require.Zero(t, told())
	edit("Which menu, Sam?", mentioned)
	require.Equal(t, 1, told())
	edit("Which menu is it, Sam?", mentioned)
	require.Equal(t, 1, told())
}

func TestDeleteComment(t *testing.T) {
	for _, tc := range []struct {
		role string
		own  bool
		want int
	}{
		{"translator", true, http.StatusOK},
		{"translator", false, http.StatusForbidden},
		{"localization_manager", false, http.StatusOK},
	} {
		t.Run(fmt.Sprintf("%s own=%t", tc.role, tc.own), func(t *testing.T) {
			api, scope := editorCatTestAPI(t, tc.role)
			keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hello", "Hello")
			rootID := mustEditorCatComment(t, scope, keyID, "fr", "comment", "", "Which one?")
			replyID := mustEditorCatComment(t, scope, keyID, "fr", "comment", "", "The first")
			otherID := mustEditorCatComment(t, scope, keyID, "fr", "comment", "", "Another thread")
			_, err := scope.Pool.Exec(t.Context(), `update project_translation_comments set parent_id=$2 where id=$1`, replyID, rootID)
			require.NoError(t, err)
			if !tc.own {
				_, err := scope.Pool.Exec(t.Context(), `update project_translation_comments set author_user_id=$2 where id=$1`, rootID, mustSecondUser(t, scope))
				require.NoError(t, err)
			}
			rec := editorCatRequestScope(api, scope, http.MethodDelete, editorCatPathFor(scope, "/files/detail/cat/comments/"+rootID+"?sourcePath=a.json&targetLocale=fr"), "")
			require.Equal(t, tc.want, rec.Code, rec.Body.String())
			rows, err := scope.Pool.Query(t.Context(), `select id::text from project_translation_comments where translation_key_id=$1`, keyID)
			require.NoError(t, err)
			left, err := pgx.CollectRows(rows, pgx.RowTo[string])
			require.NoError(t, err)
			if tc.want == http.StatusOK {
				require.Contains(t, rec.Body.String(), `"deletedCount":2`)
				require.Equal(t, []string{otherID}, left)
			} else {
				require.Len(t, left, 3)
			}
		})
	}
}
