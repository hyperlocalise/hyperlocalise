package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"reflect"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	"github.com/stretchr/testify/require"
)

type failingDatabase struct{ calls int }

func (d *failingDatabase) querier(context.Context) (memorymatch.Querier, error) {
	d.calls++
	return nil, errors.New("database unavailable")
}

func quietLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func validRequest() memoryMatchRequest {
	return memoryMatchRequest{
		SchemaVersion: memoryMatchSchemaVersion,
		MemoryIDs:     []string{"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"},
		SourceLocale:  "en-US",
		TargetLocale:  "fr-FR",
		SourceTexts:   []string{"Save changes"},
	}
}

func TestHandleRejectsInvalidRequests(t *testing.T) {
	cases := map[string]func(*memoryMatchRequest){
		"schema version": func(r *memoryMatchRequest) { r.SchemaVersion = 2 },
		"memory id":      func(r *memoryMatchRequest) { r.MemoryIDs = []string{"not-a-uuid"} },
		"source locale":  func(r *memoryMatchRequest) { r.SourceLocale = "" },
		"target locale":  func(r *memoryMatchRequest) { r.TargetLocale = " fr" },
		"many texts":     func(r *memoryMatchRequest) { r.SourceTexts = make([]string, maxTexts+1) },
		"after id":       func(r *memoryMatchRequest) { r.AfterID = "nope" },
		"through id":     func(r *memoryMatchRequest) { r.ThroughID = "1'; drop table x" },
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			database := &failingDatabase{}
			request := validRequest()
			change(&request)
			_, err := (&memoryMatchHandler{logger: quietLogger(), database: database}).Handle(t.Context(), request)
			// The runtime sends the web app the type's name, which it matches on.
			require.Equal(t, "invalidRequestError", reflect.TypeOf(err).Name())
			require.Zero(t, database.calls, "an invalid request must not reach the database")
		})
	}
}

func TestHandleFailsWhenTheDatabaseIsUnavailable(t *testing.T) {
	_, err := (&memoryMatchHandler{logger: quietLogger(), database: &failingDatabase{}}).Handle(t.Context(), validRequest())
	require.ErrorContains(t, err, "database unavailable")
}

func TestHandleLogsOneLineWithCustomerIDs(t *testing.T) {
	var logs bytes.Buffer
	request := validRequest()
	request.OrganizationID, request.ProjectID, request.JobID = "org-1", "project-1", "job-1"
	_, err := (&memoryMatchHandler{logger: slog.New(slog.NewJSONHandler(&logs, nil)), database: &failingDatabase{}}).Handle(t.Context(), request)
	require.Error(t, err)

	var entry map[string]any
	require.NoError(t, json.Unmarshal(logs.Bytes(), &entry), "expected one line, got %s", logs.String())
	require.Equal(t, "memory_match_failed", entry["event"])
	require.Equal(t, "connect_database", entry["phase"])
	require.Equal(t, "org-1", entry["organization_id"])
	require.Equal(t, "project-1", entry["project_id"])
	require.Equal(t, "job-1", entry["job_id"])
	require.EqualValues(t, 1, entry["texts"])
	require.NotContains(t, logs.String(), "Save changes")
}
