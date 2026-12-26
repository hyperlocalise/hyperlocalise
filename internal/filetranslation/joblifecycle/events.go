package joblifecycle

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Job event types a file translation run records, as job-events-contract.ts names them. Payloads
// hold counts, locale codes, error codes and IDs only: never source text, translations or
// filenames.
const (
	EventJobStarted         = "job_started"
	EventContextReady       = "context_ready"
	EventGuidelineContext   = "guideline_context"
	EventStringsExtracted   = "strings_extracted"
	EventTranslationsReused = "translations_reused"
	EventLocaleProgress     = "locale_progress"
	EventLocaleRetrying     = "locale_retrying"
	EventLocaleCompleted    = "locale_completed"
	EventLocaleFailed       = "locale_failed"
	EventJobSucceeded       = "job_succeeded"
	EventJobFailed          = "job_failed"
)

// Event is one job event. Payload is encoded as JSON; nil is stored as {}.
type Event struct {
	Type    string
	Locale  string
	Payload any
}

// LocaleProgress is the payload of a locale_progress event.
type LocaleProgress struct {
	// TranslatedCount are the strings with a translation, reused or new.
	TranslatedCount int `json:"translatedCount"`
	TotalCount      int `json:"totalCount"`
	// HeldCount are the strings left for people, which are not translated.
	HeldCount int `json:"heldCount,omitempty"`
}

// RecordEventsInput is events for one job from one run.
type RecordEventsInput struct {
	JobID string
	// WorkflowRunID, when set, must be the job's run: events from a stale run are dropped.
	WorkflowRunID string
	ActorUserID   string
	Events        []Event
}

// RecordEvents ports recordJobEvents. Progress is informational, so it is best-effort: a failed
// write is logged and returned for the caller to ignore, and never fails the job.
func (s *Store) RecordEvents(ctx context.Context, input RecordEventsInput) error {
	if len(input.Events) == 0 {
		return nil
	}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		return s.insertEvents(ctx, tx, input)
	})
	if err != nil {
		s.logger().WarnContext(ctx, "job_events_record_failed", "job_id", input.JobID, "event_types", eventTypes(input.Events),
			"error", errorName(err))
	}
	return err
}

// InsertEvents writes events in tx, as RecordEvents does, for a caller that writes them with
// other rows.
func (s *Store) InsertEvents(ctx context.Context, tx pgx.Tx, input RecordEventsInput) error {
	if len(input.Events) == 0 {
		return nil
	}
	return s.insertEvents(ctx, tx, input)
}

func (s *Store) insertEvents(ctx context.Context, tx pgx.Tx, input RecordEventsInput) error {
	var organizationID string
	var currentRunID *string
	err := tx.QueryRow(ctx, `select organization_id::text, workflow_run_id from jobs where id = $1 for update`, input.JobID).
		Scan(&organizationID, &currentRunID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("lock job for events: %w", err)
	}
	if input.WorkflowRunID != "" && (currentRunID == nil || *currentRunID != input.WorkflowRunID) {
		s.logger().WarnContext(ctx, "job_events_stale_run_ignored", "job_id", input.JobID,
			"workflow_run_id", input.WorkflowRunID, "event_types", eventTypes(input.Events))
		return nil
	}
	types := make([]string, len(input.Events))
	locales := make([]*string, len(input.Events))
	payloads := make([]string, len(input.Events))
	for i, event := range input.Events {
		types[i] = event.Type
		if event.Locale != "" {
			locale := event.Locale
			locales[i] = &locale
		}
		payload := event.Payload
		if payload == nil {
			payload = map[string]any{}
		}
		encoded, err := encodeJSON(payload)
		if err != nil {
			return err
		}
		payloads[i] = encoded
	}
	if _, err := tx.Exec(ctx, `
        insert into job_events (job_id, organization_id, workflow_run_id, actor_user_id, type, locale, payload)
        select $1, $2::uuid, nullif($3, ''), nullif($4, '')::uuid, e.type, e.locale, e.payload::jsonb
        from unnest($5::text[], $6::text[], $7::text[]) with ordinality as e(type, locale, payload, n)
        order by e.n`,
		input.JobID, organizationID, input.WorkflowRunID, input.ActorUserID, types, locales, payloads); err != nil {
		return fmt.Errorf("insert job events: %w", err)
	}
	return nil
}

func eventTypes(events []Event) string {
	types := make([]string, len(events))
	for i, event := range events {
		types[i] = event.Type
	}
	return strings.Join(types, ",")
}

// errorName names an error for a log without its message, which may hold database values.
func errorName(err error) string {
	if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok {
		return "postgres_" + pgErr.Code
	}
	return fmt.Sprintf("%T", err)
}

// LocaleOutcomeEvents ports localeOutcomeEvents: locale_completed for each output file and
// locale_failed, with why, for each failed locale. held is how many strings of a locale were left
// for people.
func LocaleOutcomeEvents(outputFiles []OutputFile, failedLocales []string, failures map[string]LocaleFailure, held map[string]int) []Event {
	events := make([]Event, 0, len(outputFiles)+len(failedLocales))
	for _, file := range outputFiles {
		payload := map[string]any{"fileId": file.FileID}
		if held[file.Locale] > 0 {
			payload["heldCount"] = held[file.Locale]
		}
		events = append(events, Event{Type: EventLocaleCompleted, Locale: file.Locale, Payload: payload})
	}
	for _, locale := range failedLocales {
		events = append(events, Event{Type: EventLocaleFailed, Locale: locale, Payload: failures[locale].payload()})
	}
	return events
}
