package queries

import (
	"encoding/json"
	"fmt"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/stretchr/testify/require"
)

func text(value string) *string { return &value }

func requireCode(t *testing.T, err error, status int, code string) {
	t.Helper()
	var failure *contenteditor.Error
	require.ErrorAs(t, err, &failure)
	require.Equal(t, code, failure.Code)
	require.Equal(t, status, failure.Status)
}

func TestWhoMayChangeQueries(t *testing.T) {
	for role, allowed := range map[string]bool{
		"admin": true, "localization_manager": true, "developer": true, "translator": true, "reviewer": true,
		"member": false, "": false,
	} {
		require.Equal(t, allowed, Actor{Role: role}.CanMutate(), role)
	}

	require.True(t, Actor{UserID: "u1", Role: "member"}.CanChangeReply("u1"))
	require.True(t, Actor{UserID: "u2", Role: "admin"}.CanChangeReply("u1"))
	require.False(t, Actor{UserID: "u2", Role: "member"}.CanChangeReply("u1"))
	require.False(t, Actor{UserID: "u2", Role: "localization_manager"}.CanChangeReply("u1"))
}

// A refusal must come before any database work: these rules have no pool.
func TestRefusedBeforeAnythingIsRead(t *testing.T) {
	ctx, project := t.Context(), Project{ID: "p1"}
	reader, writer := Actor{Role: "member"}, Actor{Role: "translator"}
	closed := Project{ID: "p1", GrantScope: &contenteditor.ProjectGrantScope{}}

	_, err := Rules{}.Create(ctx, reader, project, NewQuery{Title: "Which tone?"})
	requireCode(t, err, 403, "forbidden")
	_, err = Rules{}.Create(ctx, writer, closed, NewQuery{Title: "Which tone?", TargetLocale: text("fr-FR")})
	requireCode(t, err, 403, "forbidden")
	_, err = Rules{}.Create(ctx, writer, project, NewQuery{Title: "  "})
	requireCode(t, err, 400, "invalid_issue_sheet_issue_payload")

	requireCode(t, Rules{}.Update(ctx, reader, project, "q1", Change{Status: text("resolved")}), 403, "forbidden")
	requireCode(t, Rules{}.Update(ctx, writer, closed, "q1", Change{
		TargetLocale: Nullable{Present: true, Value: text("fr-FR")},
	}), 403, "forbidden")
	requireCode(t, Rules{}.SetValue(ctx, reader, project, "q1", PriorityColumn, nil), 403, "forbidden")
	_, err = Rules{}.Delete(ctx, reader, project, "q1")
	requireCode(t, err, 403, "forbidden")

	_, err = Rules{}.AddReply(ctx, reader, "p1", "q1", NewReply{Body: " \n"})
	requireCode(t, err, 400, "invalid_issue_comment_payload")
	requireCode(t, Rules{}.EditReply(ctx, reader, "p1", "q1", "r1", ReplyChange{}), 400, "invalid_issue_comment_payload")
}

func TestChangeAssignments(t *testing.T) {
	sets, _ := Change{}.assignments("o", "p", "q")
	require.Empty(t, sets)

	sets, args := Change{
		Title: text("New"), Status: text("resolved"),
		AssigneeUserID: Nullable{Present: true},
	}.assignments("o", "p", "q")
	require.Equal(t, []string{"title = $4", "status = $5", "resolved_at = $6", "assignee_user_id = $7"}, sets)
	require.Equal(t, []any{"o", "p", "q", "New", "resolved"}, args[:5])
	require.NotNil(t, args[5])
	require.Nil(t, args[6])

	_, args = Change{Status: text("open")}.assignments("o", "p", "q")
	require.Nil(t, args[4], "an open query has no resolved time")
}

func TestChangeAlters(t *testing.T) {
	before := Before{Status: "open", IssueType: "general_question", AssigneeUserID: text("u1")}
	assign := func(id *string) Change { return Change{AssigneeUserID: Nullable{Present: true, Value: id}} }
	require.False(t, Change{Status: text("open")}.Alters(before))
	require.True(t, Change{Status: text("resolved")}.Alters(before))
	require.True(t, Change{IssueType: text("qa_failure")}.Alters(before))
	require.False(t, assign(text("u1")).Alters(before))
	require.True(t, assign(text("u2")).Alters(before))
	require.True(t, assign(nil).Alters(before))
	require.False(t, Change{}.Alters(before))
}

func TestNullableTellsLeftOutFromNull(t *testing.T) {
	var body struct{ A, B, C Nullable }
	require.NoError(t, json.Unmarshal([]byte(`{"A":"x","B":null}`), &body))
	require.Equal(t, Nullable{Present: true, Value: text("x")}, body.A)
	require.Equal(t, Nullable{Present: true}, body.B)
	require.Equal(t, Nullable{}, body.C)
	require.Error(t, json.Unmarshal([]byte(`{"A":1}`), &body))
}

func TestColumnValue(t *testing.T) {
	priority := []byte(`{"options":[{"id":"P0"},{"id":"P1"}]}`)
	for _, cleared := range []string{"", "null", `""`} {
		value, err := columnValue("select", priority, json.RawMessage(cleared))
		require.NoError(t, err)
		require.Nil(t, value)
	}
	value, err := columnValue("select", priority, json.RawMessage(`"P1"`))
	require.NoError(t, err)
	require.Equal(t, "P1", value)
	for _, wrong := range []string{`"P9"`, `1`, `["P1"]`} {
		_, err = columnValue("select", priority, json.RawMessage(wrong))
		requireCode(t, err, 400, "invalid_issue_sheet_select_value")
	}
	value, err = columnValue("long_text", nil, json.RawMessage(`"Ask Ada"`))
	require.NoError(t, err)
	require.Equal(t, "Ask Ada", value)
	_, err = columnValue("long_text", nil, json.RawMessage(`{`))
	requireCode(t, err, 400, "invalid_issue_sheet_value_payload")
}

func TestUniqueIDs(t *testing.T) {
	require.Equal(t, []string{"a", "b"}, UniqueIDs([]string{" a ", "", "a", "b", " a"}))
	// The database column holds a list, never null.
	for _, none := range [][]string{nil, {"", "  "}} {
		raw, err := json.Marshal(UniqueIDs(none))
		require.NoError(t, err)
		require.Equal(t, "[]", string(raw))
	}
	many := make([]string, 0, 80)
	for i := range 80 {
		many = append(many, fmt.Sprintf(" id-%d ", i%10))
	}
	require.Len(t, UniqueIDs(many), 10)
}
