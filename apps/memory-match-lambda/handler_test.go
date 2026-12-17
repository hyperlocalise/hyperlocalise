package main

import (
	"context"
	"errors"
	"io"
	"log/slog"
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
		"many memories":  func(r *memoryMatchRequest) { r.MemoryIDs = make([]string, maxMemories+1) },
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
			require.ErrorIs(t, err, errInvalidRequest)
			require.Zero(t, database.calls, "an invalid request must not reach the database")
		})
	}
}

func TestHandleFailsWhenTheDatabaseIsUnavailable(t *testing.T) {
	_, err := (&memoryMatchHandler{logger: quietLogger(), database: &failingDatabase{}}).Handle(t.Context(), validRequest())
	require.ErrorContains(t, err, "database unavailable")
}
