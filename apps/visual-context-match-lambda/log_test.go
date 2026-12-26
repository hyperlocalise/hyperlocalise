package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"testing"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/stretchr/testify/require"
)

func TestProcessResultsCarryCustomerIDs(t *testing.T) {
	fileID := "file-1"
	process := claimedProcess{
		ID: "proc-1", OrganizationID: "org-1", ProjectID: "project-1", ScreenshotID: "shot-1", SourceFileID: &fileID,
		Attempts: 1, ScreenshotStatus: "ready",
	}
	notReady := process
	notReady.ScreenshotStatus = "uploading"
	lastAttempt := process
	lastAttempt.Attempts = maxMatchAttempts
	for _, tc := range []struct {
		name  string
		repo  *fakeMatchRepo
		event string
		level string
		retry bool
	}{
		{"completed", &fakeMatchRepo{ok: true, process: process}, "visual_context_match_completed", "INFO", false},
		{"not ready", &fakeMatchRepo{ok: true, process: notReady}, "visual_context_match_rejected", "WARN", false},
		{"will be retried", &fakeMatchRepo{ok: true, process: process, loadErr: errors.New("db down")}, "visual_context_match_failed", "WARN", true},
		{"last attempt", &fakeMatchRepo{ok: true, process: lastAttempt, loadErr: errors.New("db down")}, "visual_context_match_exhausted", "ERROR", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var logs bytes.Buffer
			worker := testWorker(t, tc.repo, &fakeDetector{}, nil)
			retry := lambdalog.Message(context.Background(), slog.New(slog.NewJSONHandler(&logs, nil)), events.SQSMessage{}, func(ctx context.Context) lambdalog.Result {
				result, err := worker.Process(ctx, "proc-1")
				require.Equal(t, result.Retry, err != nil, "an error and a retry go together")
				return result
			})
			require.Equal(t, tc.retry, retry)

			var entry map[string]any
			require.NoError(t, json.Unmarshal(logs.Bytes(), &entry), "expected one line, got %s", logs.String())
			require.Equal(t, tc.event, entry["event"])
			require.Equal(t, tc.level, entry["level"])
			require.Equal(t, "org-1", entry["organization_id"])
			require.Equal(t, "project-1", entry["project_id"])
			require.Equal(t, "file-1", entry["source_file_id"])
			require.Equal(t, "shot-1", entry["screenshot_id"])
		})
	}
}
