package projecttm

import (
	"context"
	"encoding/json"
	"log/slog"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
)

const agentTranslationEventType = "string_segment_translation_updated"

type agentActivityInput struct {
	organizationID string
	projectID      string
	jobID          string
	sourcePath     string
	targetLocale   string
	nextStatus     string
	segments       []segmentChange
}

var (
	leadingDotSlashes = regexp.MustCompile(`^(?:\./)+`)
	repeatedSlashes   = regexp.MustCompile(`/+`)
)

// normalizeSourcePath writes a path the way activity events store it (normalizeSourcePath in
// the web app's file-storage records).
func normalizeSourcePath(path string) string {
	path = strings.ReplaceAll(path, `\`, "/")
	path = leadingDotSlashes.ReplaceAllString(path, "")
	return repeatedSlashes.ReplaceAllString(path, "/")
}

// activityFileName is the path's last segment (fileActivityFileName).
func activityFileName(sourcePath string) string {
	parts := strings.Split(sourcePath, "/")
	for _, part := range slices.Backward(parts) {
		if part != "" {
			return part
		}
	}
	return sourcePath
}

// agentTranslationEvents are the events a file job's write records, one per string, so each
// string's activity shows that the agent added or changed it and links to the job
// (enqueueFileJobAgentTranslationActivities). The job's model is not named.
func agentTranslationEvents(in agentActivityInput, now time.Time) ([]activitylog.Event, error) {
	sourcePath := normalizeSourcePath(in.sourcePath)
	fileName := activityFileName(sourcePath)
	events := make([]activitylog.Event, 0, len(in.segments))
	for _, segment := range in.segments {
		payload := map[string]any{
			"fileName":   fileName,
			"name":       fileName,
			"projectId":  in.projectID,
			"segmentId":  segment.segmentID,
			"sourcePath": sourcePath,
			"change":     segment.change,
			"jobId":      in.jobID,
			"nextStatus": in.nextStatus,
		}
		if in.targetLocale != "" {
			payload["targetLocale"] = in.targetLocale
		}
		encoded, err := json.Marshal(payload)
		if err != nil {
			return nil, err
		}
		event := activitylog.Event{
			ActorKind:      "agent",
			CreatedAt:      now.UTC().Format(time.RFC3339Nano),
			EventType:      agentTranslationEventType,
			ID:             uuid.NewString(),
			OrganizationID: in.organizationID,
			Payload:        encoded,
			TargetID:       segment.segmentID,
			TargetKind:     "string_segment",
		}
		message := activitylog.Message{Event: event, MessageType: activitylog.MessageType, SchemaVersion: activitylog.SchemaVersion}
		if err := activitylog.ValidateMessage(message); err != nil {
			return nil, err
		}
		events = append(events, event)
	}
	return events, nil
}

// recordAgentTranslationActivities records the events after the write commits. Like the web app,
// which queues them, a failure is logged and never fails the save.
func recordAgentTranslationActivities(ctx context.Context, db DB, in agentActivityInput) {
	if len(in.segments) == 0 {
		return
	}
	events, err := agentTranslationEvents(in, time.Now())
	if err == nil {
		err = insertEvents(ctx, db, in.organizationID, events)
	}
	if err != nil {
		slog.ErrorContext(ctx, "file_translation_activity_record_failed",
			"job_id", in.jobID, "events", len(in.segments), "error", err)
	}
}

func insertEvents(ctx context.Context, db DB, organizationID string, events []activitylog.Event) error {
	n := len(events)
	ids, targetIDs, payloads, createdAts := make([]string, n), make([]string, n), make([]string, n), make([]time.Time, n)
	for i, event := range events {
		createdAt, err := event.CreatedTime()
		if err != nil {
			return err
		}
		ids[i], targetIDs[i], payloads[i], createdAts[i] = event.ID, event.TargetID, string(event.Payload), createdAt
	}
	_, err := db.Exec(ctx, `
		insert into organization_activity_events (
			id, organization_id, actor_kind, actor_user_id, actor_credential_id, event_type, target_kind,
			target_id, payload, created_at
		)
		select e.id, $1, 'agent', null, null, $2, 'string_segment', e.target_id, e.payload::jsonb, e.created_at
		from unnest($3::uuid[], $4::text[], $5::text[], $6::timestamptz[]) with ordinality
			as e(id, target_id, payload, created_at, position)
		order by e.position
		on conflict (id) do nothing`,
		organizationID, agentTranslationEventType, ids, targetIDs, payloads, createdAts)
	return err
}
