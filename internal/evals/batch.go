package evals

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
)

// CodeBatchNotFound names a batch that isn't the workspace's.
const CodeBatchNotFound = "eval_batch_not_found"

// Batch is runs of the same two versions in several languages of a project. Those over
// MaxWorkingRuns wait for their turn.
type Batch struct {
	ID        string `json:"id"`
	ProjectID string `json:"projectId"`
	// SkippedLocales have too few approved translations for a run.
	SkippedLocales []string  `json:"skippedLocales"`
	CreatedAt      time.Time `json:"createdAt"`
}

// NewBatch is what a caller asks for. Every language gets a new test set of at most Size strings.
type NewBatch struct {
	ProjectID          string          `json:"projectId"`
	Size               *int            `json:"size"`
	Languages          []BatchLanguage `json:"languages"`
	BaselineVersionID  string          `json:"baselineVersionId"`
	CandidateVersionID string          `json:"candidateVersionId"`
}

// BatchLanguage is one language of a NewBatch and the name of its test set.
type BatchLanguage struct {
	TargetLocale string `json:"targetLocale"`
	Name         string `json:"name"`
}

// CreateBatch starts a run for each language that has enough approved translations.
func (s *Service) CreateBatch(ctx context.Context, organizationID, userID string, in NewBatch) (Batch, error) {
	if err := s.requireQueue(); err != nil {
		return Batch{}, err
	}
	if len(in.Languages) == 0 || len(in.Languages) > MaxOpenRuns {
		return Batch{}, invalid("invalid_languages", "Choose between 1 and "+strconv.Itoa(MaxOpenRuns)+" languages")
	}
	versions, err := s.runVersions(ctx, organizationID, in.BaselineVersionID, in.CandidateVersionID)
	if err != nil {
		return Batch{}, err
	}
	inputs := make([]TestSetInput, len(in.Languages))
	seen := map[string]bool{}
	for i, language := range in.Languages {
		if seen[language.TargetLocale] {
			return Batch{}, invalid("invalid_languages", "Choose each language once")
		}
		seen[language.TargetLocale] = true
		if inputs[i], err = s.checkTestSet(ctx, organizationID, userID, NewTestSet{
			ProjectID: in.ProjectID, Name: language.Name, TargetLocale: language.TargetLocale, Size: in.Size,
		}); err != nil {
			return Batch{}, err
		}
	}
	if err := s.requireAI(ctx, organizationID, in.ProjectID); err != nil {
		return Batch{}, err
	}
	var open int
	if err := s.DB.QueryRow(ctx, `
        select count(*) from eval_runs where organization_id = $1 and status in ('preparing', 'running')`, organizationID).Scan(&open); err != nil {
		return Batch{}, err
	}
	if open+len(inputs) > MaxOpenRuns {
		return Batch{}, refuse(http.StatusConflict, CodeTooManyRuns,
			"At most "+strconv.Itoa(MaxOpenRuns)+" evals can run or wait at once, and "+strconv.Itoa(open)+" do. Choose fewer languages, or wait")
	}

	batch := Batch{ProjectID: in.ProjectID, SkippedLocales: []string{}}
	var setIDs []string
	var callLimits []int
	for _, input := range inputs {
		id, count, err := CreateTestSet(ctx, s.DB, input)
		if errors.Is(err, ErrTooFewStrings) {
			batch.SkippedLocales = append(batch.SkippedLocales, input.TargetLocale)
			continue
		}
		if err != nil {
			return Batch{}, err
		}
		setIDs, callLimits = append(setIDs, id), append(callLimits, DefaultCallLimit(count))
	}
	if len(setIDs) == 0 {
		return Batch{}, refuse(http.StatusConflict, "too_few_approved_translations",
			"People must have approved at least "+strconv.Itoa(MinTestStrings)+" different strings in a language, and none of these has that many")
	}
	if err := s.DB.QueryRow(ctx, `
        with batch as (
            insert into eval_batches (organization_id, project_id, skipped_locales, created_by_user_id) values ($1, $2, $3, $4) returning id, created_at
        ), runs as (
            insert into eval_runs (organization_id, project_id, test_set_id, baseline_version_id, candidate_version_id, judge_model, call_limit, created_by_user_id, batch_id, started_at)
            select $1, $2, r.set_id, $5::uuid, $6::uuid, $7, r.call_limit, $4, batch.id, null
            from batch, unnest($8::uuid[], $9::int[]) r(set_id, call_limit)
        )
        select id::text, created_at from batch`,
		organizationID, in.ProjectID, batch.SkippedLocales, userID, in.BaselineVersionID, in.CandidateVersionID,
		DefaultJudge(versions[0].Model, versions[1].Model), setIDs, callLimits).Scan(&batch.ID, &batch.CreatedAt); err != nil {
		return Batch{}, fmt.Errorf("save batch: %w", err)
	}
	s.startWaiting(ctx, organizationID)
	return batch, nil
}

// Batch gives a batch of the workspace with its runs, by language.
func (s *Service) Batch(ctx context.Context, organizationID, id string) (Batch, []Run, error) {
	id, err := parseID(id, CodeBatchNotFound, "Eval not found")
	if err != nil {
		return Batch{}, nil, err
	}
	var batch Batch
	err = s.DB.QueryRow(ctx, `
        select id::text, project_id, skipped_locales, created_at from eval_batches where organization_id = $1 and id = $2`, organizationID, id).
		Scan(&batch.ID, &batch.ProjectID, &batch.SkippedLocales, &batch.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Batch{}, nil, notFound(CodeBatchNotFound, "Eval not found")
	}
	if err != nil {
		return Batch{}, nil, err
	}
	rows, err := s.DB.Query(ctx, `
        select `+runColumns+` from eval_runs where organization_id = $1 and batch_id = $2
        order by (select target_locale from eval_test_sets where id = eval_runs.test_set_id), id`, organizationID, id)
	if err != nil {
		return Batch{}, nil, err
	}
	runs, err := pgx.CollectRows(rows, scanRun)
	return batch, runs, err
}

// CancelBatch ends the runs of a batch that haven't ended.
func (s *Service) CancelBatch(ctx context.Context, organizationID, id string) error {
	batch, _, err := s.Batch(ctx, organizationID, id)
	if err != nil {
		return err
	}
	tag, err := s.DB.Exec(ctx, `
        update eval_runs set status = 'cancelled', completed_at = now()
        where batch_id = $1 and organization_id = $2 and status in ('preparing', 'running')`, batch.ID, organizationID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return refuse(http.StatusConflict, CodeRunEnded, "This eval has already ended")
	}
	s.startWaiting(ctx, organizationID)
	return nil
}

// runVersions gives the two versions of a new run, the baseline first.
func (s *Service) runVersions(ctx context.Context, organizationID, baseline, candidate string) ([]SavedVersion, error) {
	baselineID, err := parseID(baseline, CodeVersionNotFound, "Version not found")
	if err != nil {
		return nil, err
	}
	candidateID, err := parseID(candidate, CodeVersionNotFound, "Version not found")
	if err != nil {
		return nil, err
	}
	if baselineID == candidateID {
		return nil, invalid("same_version", "Choose two different versions")
	}
	versions, err := s.Versions(ctx, organizationID, baselineID, candidateID)
	if err != nil {
		return nil, err
	}
	if len(versions) != 2 {
		return nil, notFound(CodeVersionNotFound, "Version not found")
	}
	if versions[0].ID != baselineID {
		slices.Reverse(versions)
	}
	return versions, nil
}

// startWaiting starts the workspace's runs whose turn has come. The Lambda does the same when a run
// ends, and its sweep finds those that nobody started.
func (s *Service) startWaiting(ctx context.Context, organizationID string) {
	if s.Queue == nil {
		return
	}
	ctx = context.WithoutCancel(ctx)
	messages, err := claimWaiting(ctx, s.DB, organizationID)
	if err != nil {
		slog.WarnContext(ctx, "eval_waiting_start_failed", "error", err)
		return
	}
	for _, message := range messages {
		// publishRun logs a failure and fails the run, which its page then shows.
		_ = s.publishRun(ctx, message.RunID)
	}
}

// claimWaiting takes the oldest waiting runs of each workspace that has fewer than MaxWorkingRuns at
// work, or of one workspace, and gives the messages that start them.
func claimWaiting(ctx context.Context, db DB, organizationID string) ([]Message, error) {
	rows, err := db.Query(ctx, `
with free as (
  select organization_id, $1 - count(started_at) as places
  from eval_runs
  where status in ('preparing', 'running') and ($2 = '' or organization_id = nullif($2, '')::uuid)
  group by organization_id
  having count(*) > count(started_at) and count(started_at) < $1
), next as (
  select r.id from free cross join lateral (
    select id from eval_runs
    where organization_id = free.organization_id and status = 'preparing' and started_at is null
    order by created_at, id limit free.places
  ) r
)
update eval_runs set started_at = now(), last_progress_at = now()
where id in (select id from next) and status = 'preparing' and started_at is null
returning id::text`, MaxWorkingRuns, organizationID)
	if err != nil {
		return nil, fmt.Errorf("start waiting runs: %w", err)
	}
	messages, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Message, error) {
		message := Message{Kind: KindPrepare}
		return message, row.Scan(&message.RunID)
	})
	if err != nil {
		return nil, fmt.Errorf("start waiting runs: %w", err)
	}
	return messages, nil
}
