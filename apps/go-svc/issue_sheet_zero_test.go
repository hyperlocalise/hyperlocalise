package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func issueReq(method, target, body string) *http.Request {
	req := httptest.NewRequest(method, target, strings.NewReader(body))
	return req
}

func TestOwnedIssueSheetProject(t *testing.T) {
	actor := issueSheetActor{userID: "user", organizationID: "org", role: "admin"}
	api := &issueSheetAPI{pool: errorPool{err: errors.New("db")}}
	_, err := api.readableProject(context.Background(), actor, "  ")
	require.EqualError(t, err, "project_not_found")

	_, err = api.readableProject(context.Background(), actor, "project_1")
	require.EqualError(t, err, "db")

	pool := &scriptPool{steps: []dbStep{{op: opQueryRow, err: pgx.ErrNoRows}}}
	api.pool = pool
	_, err = api.readableProject(context.Background(), actor, "project_1")
	require.EqualError(t, err, "project_not_found")
}

func TestResolveIssueID(t *testing.T) {
	api := &issueSheetAPI{}
	legacy := uuid.NewString()
	pool := &scriptPool{steps: []dbStep{{op: opQueryRow, scan: []any{legacy}}}}
	api.pool = pool
	id, err := api.resolveIssueID(context.Background(), "org", "project", legacy)
	require.NoError(t, err)
	require.Equal(t, legacy, id)

	pool = &scriptPool{steps: []dbStep{{op: opQueryRow, err: pgx.ErrNoRows}}}
	api.pool = pool
	_, err = api.resolveIssueID(context.Background(), "org", "project", "PROJ-1")
	require.EqualError(t, err, "issue_not_found")

	pool = &scriptPool{steps: []dbStep{{op: opQueryRow, err: errors.New("db")}}}
	api.pool = pool
	_, err = api.resolveIssueID(context.Background(), "org", "project", "PROJ-1")
	require.EqualError(t, err, "db")
}

func TestMapTemplateConfig(t *testing.T) {
	api := &issueSheetAPI{}
	config, err := api.mapTemplateConfig(context.Background(), "org", "project", nil)
	require.NoError(t, err)
	require.Nil(t, config["defaultTemplateKey"])
	require.Empty(t, config["assigneeByTemplate"])

	_, err = api.mapTemplateConfig(context.Background(), "org", "project", []byte("{"))
	require.Error(t, err)
}

func TestIssueSheetHandlerGuards(t *testing.T) {
	member := issueSheetActor{role: "member", organizationID: "org", userID: "user"}
	admin := issueSheetActor{role: "admin", organizationID: "org", userID: "user"}
	project := issueSheetProject{ID: "project"}
	api := &issueSheetAPI{pool: errorPool{err: errors.New("db")}}
	req := issueReq(http.MethodPost, "/", "{}")

	_, _, err := api.createIssueHandler(req, member, project)
	require.EqualError(t, err, "forbidden")
	_, _, err = api.createColumnHandler(req, member, project)
	require.EqualError(t, err, "forbidden")
	_, _, err = api.reorderColumnsHandler(req, member, project)
	require.EqualError(t, err, "forbidden")
	_, _, err = api.putTemplateConfigHandler(req, member, project)
	require.EqualError(t, err, "forbidden")
	_, _, err = api.updateIssueHandler(req, member, project)
	require.EqualError(t, err, "forbidden")
	_, _, err = api.deleteIssueHandler(req, member, project)
	require.EqualError(t, err, "forbidden")
	_, _, err = api.createRelationshipHandler(req, member, project)
	require.EqualError(t, err, "forbidden")
	_, _, err = api.deleteRelationshipHandler(req, member, project)
	require.EqualError(t, err, "forbidden")

	columns := issueReq(http.MethodPatch, "/", "{}")
	columns.SetPathValue("first", "columns")
	columns.SetPathValue("second", "col")
	_, _, err = api.patchTwoSegmentHandler(columns, member, project)
	require.EqualError(t, err, "forbidden")
	_, _, err = api.deleteTwoSegmentHandler(columns, member, project)
	require.EqualError(t, err, "forbidden")

	values := issueReq(http.MethodPatch, "/", "{}")
	values.SetPathValue("first", "PROJ-1")
	values.SetPathValue("second", "values")
	_, _, err = api.patchTwoSegmentHandler(values, member, project)
	require.EqualError(t, err, "forbidden")

	other := issueReq(http.MethodPatch, "/", "{}")
	other.SetPathValue("first", "PROJ-1")
	other.SetPathValue("second", "nope")
	_, _, err = api.patchTwoSegmentHandler(other, admin, project)
	require.ErrorIs(t, err, errIssueSheetUnmatched)
	_, _, err = api.deleteTwoSegmentHandler(other, admin, project)
	require.ErrorIs(t, err, errIssueSheetUnmatched)

	sub := issueReq(http.MethodDelete, "/", "")
	sub.SetPathValue("first", "PROJ-1")
	sub.SetPathValue("second", "subscription")
	_, _, err = api.deleteTwoSegmentHandler(sub, member, project)
	require.EqualError(t, err, "db")

	_, _, err = api.listIssuesHandler(issueReq(http.MethodGet, "/", ""), admin, project)
	require.Error(t, err)
	_, _, err = api.listAssignableMembersHandler(issueReq(http.MethodGet, "/", ""), admin, project)
	require.Error(t, err)
	_, _, err = api.listColumnsHandler(issueReq(http.MethodGet, "/", ""), admin, project)
	require.EqualError(t, err, "db")
	_, _, err = api.getIssueHandler(issueReq(http.MethodGet, "/", ""), admin, project)
	require.Error(t, err)
	feed := issueReq(http.MethodGet, "/", "")
	feed.SetPathValue("issueId", "PROJ-1")
	_, _, err = api.listFeedHandler(feed, admin, project)
	require.Error(t, err)
	_, _, err = api.listSubscriptionsHandler(feed, admin, project)
	require.Error(t, err)
	_, _, err = api.watchIssueHandler(feed, admin, project)
	require.Error(t, err)
	_, _, err = api.createCommentHandler(issueReq(http.MethodPost, "/", "{}"), admin, project)
	require.Error(t, err)
	comment := issueReq(http.MethodPatch, "/", "{}")
	comment.SetPathValue("issueId", "PROJ-1")
	comment.SetPathValue("commentId", "c1")
	_, _, err = api.updateCommentHandler(comment, admin, project)
	require.Error(t, err)
	_, _, err = api.deleteCommentHandler(comment, admin, project)
	require.Error(t, err)
	_, _, err = api.listRelationshipsHandler(feed, admin, project)
	require.Error(t, err)

	adminReq := issueReq(http.MethodPost, "/", "{")
	adminReq.SetPathValue("issueId", "PROJ-1")
	_, _, err = api.createIssueHandler(adminReq, admin, project)
	require.Error(t, err)
	_, _, err = api.createColumnHandler(adminReq, admin, project)
	require.Error(t, err)
	_, _, err = api.createRelationshipHandler(adminReq, admin, project)
	require.Error(t, err)
	_, _, err = api.deleteRelationshipHandler(adminReq, admin, project)
	require.Error(t, err)
}
