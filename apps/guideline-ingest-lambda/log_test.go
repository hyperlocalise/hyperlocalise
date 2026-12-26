package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"testing"

	"github.com/aws/aws-lambda-go/events"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines/ingest"
	"github.com/hyperlocalise/hyperlocalise/internal/textextract"
	"github.com/stretchr/testify/require"
)

func TestHandleLogsOneLineWithCustomerIDs(t *testing.T) {
	body, err := ingest.Encode(extractMessage())
	require.NoError(t, err)
	for _, tc := range []struct {
		name      string
		extractor fakeExtractor
		indexErr  error
		event     string
		level     string
		retry     bool
	}{
		{"indexed", fakeExtractor{text: "Secret tone"}, nil, "guideline_ingest_processed", "INFO", false},
		{"no text", fakeExtractor{err: textextract.ErrNoText}, nil, "guideline_ingest_failed", "WARN", false},
		{"index down", fakeExtractor{text: "Secret tone"}, errors.New("index unavailable"), "guideline_ingest_failed", "ERROR", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var logs bytes.Buffer
			doc := processingDoc()
			doc.ProjectID = "project-1"
			handler := &guidelineIngestHandler{
				logger: slog.New(slog.NewJSONHandler(&logs, nil)),
				newProcessor: func(context.Context) (*processor, error) {
					return &processor{store: &fakeStore{doc: doc, readyHit: true}, indexer: &fakeIndexer{err: tc.indexErr}, extractor: tc.extractor, objects: fakeObjects{}}, nil
				},
			}
			_, err := handler.Handle(context.Background(), events.SQSEvent{Records: []events.SQSMessage{{MessageId: "m1", Body: string(body)}}})
			require.NoError(t, err)

			var entry map[string]any
			require.NoError(t, json.Unmarshal(logs.Bytes(), &entry), "expected one line, got %s", logs.String())
			require.Equal(t, tc.event, entry["event"])
			require.Equal(t, tc.level, entry["level"])
			require.Equal(t, tc.retry, entry["retry"])
			require.Equal(t, extractMessage().OrganizationID, entry["organization_id"])
			require.Equal(t, "project-1", entry["project_id"])
			require.Equal(t, extractMessage().DocumentID, entry["document_id"])
			require.NotContains(t, logs.String(), "Secret")
			if tc.extractor.err != nil {
				require.Equal(t, "no_text", entry["extraction_code"])
			}
		})
	}
}
