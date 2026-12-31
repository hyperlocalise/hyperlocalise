package evals

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// Sizes of a test set.
const (
	MinTestStrings     = 30
	DefaultTestStrings = 300
	MaxTestStrings     = 1000
	// maxTestTextLength leaves out very long texts, which say more about a model's limits than
	// about its translations.
	maxTestTextLength = 4000
)

// ErrTooFewStrings means that people have not approved enough translations for a test set.
var ErrTooFewStrings = errors.New("too few approved translations")

// TestSetInput describes a test set to make.
type TestSetInput struct {
	OrganizationID string
	ProjectID      string
	Name           string
	SourceLocale   string
	TargetLocale   string
	// Size is how many strings to take. Fewer are taken when the project has fewer.
	Size   int
	UserID string
}

// CreateTestSet takes a random sample of the project's translations that a person approved, each
// source text once. The set keeps its own copy, so that later edits do not change old results.
//
// AI drafts that a person approved unchanged stay in the sample: without them it would hold only the
// strings that the model of the drafts got wrong. referenceFromAI keeps their text from the judge.
func CreateTestSet(ctx context.Context, pool interface {
	Begin(ctx context.Context) (pgx.Tx, error)
}, input TestSetInput,
) (id string, count int, err error) {
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
insert into eval_test_sets (organization_id, project_id, name, source_locale, target_locale, string_count, created_by_user_id)
values ($1::uuid, $2, $3, $4, $5, 0, $6::uuid) returning id::text`,
			input.OrganizationID, input.ProjectID, input.Name, input.SourceLocale, input.TargetLocale, input.UserID).Scan(&id); err != nil {
			return fmt.Errorf("create test set: %w", err)
		}
		tag, err := tx.Exec(ctx, `
with approved as (
  select distinct on (k.normalized_source_text)
    k.key, k.source_text, k.normalized_source_text, t.text, t.origin,
    lower(coalesce(substring(f.source_path from '\.[^./]+$'), '')) as extension
  from project_translations t
  join project_translation_keys k on k.id = t.translation_key_id
  left join repository_source_files f on f.id = k.repository_source_file_id
  where t.organization_id = $2::uuid and t.project_id = $3 and t.target_locale = $4
    and t.status = 'approved' and t.reviewed_by_user_id is not null and not t.source_outdated
    and k.branch_name = 'main' and not k.is_hidden and not k.plural_target_only and not coalesce(f.is_hidden, false)
    and btrim(k.source_text) <> '' and btrim(t.text) <> ''
    and length(k.source_text) <= $5 and length(t.text) <= $5
  order by k.normalized_source_text, t.reviewed_at desc nulls last, t.id
), sampled as (
  select * from approved order by random() limit $6
)
insert into eval_test_strings (test_set_id, ordinal, key, source_extension, source_text, normalized_source_text, reference_text, reference_origin)
select $1::uuid, row_number() over () - 1, key, extension, source_text, normalized_source_text, text, origin from sampled`,
			id, input.OrganizationID, input.ProjectID, input.TargetLocale, maxTestTextLength, input.Size)
		if err != nil {
			return fmt.Errorf("sample translations: %w", err)
		}
		count = int(tag.RowsAffected())
		if count < MinTestStrings {
			return ErrTooFewStrings
		}
		if _, err := tx.Exec(ctx, `update eval_test_sets set string_count = $2 where id = $1::uuid`, id, count); err != nil {
			return fmt.Errorf("count test strings: %w", err)
		}
		return nil
	})
	return id, count, err
}

// referenceFromAI is true for a string whose approved text is an AI draft that nobody changed. It
// shows how the model of the draft writes, not what a person prefers. Sets made before the origin was
// kept may hold such drafts too.
const referenceFromAI = `coalesce(t.reference_origin, 'machine') = 'machine'`

// EstimateCalls is how many model calls a run needs when no answer is sent back or tried again.
func EstimateCalls(strings int) int { return strings * CallsPerString }

// DefaultCallLimit leaves half as much again for answers that are sent back or tried again.
func DefaultCallLimit(strings int) int { return EstimateCalls(strings) * 3 / 2 }

// judges are the models that judge by default, in order of preference.
var judges = []string{"google/gemini-3.8-flash", "anthropic/claude-sonnet-5", "openai/gpt-6-luna"}

// DefaultJudge is a model from another provider than both versions', because models tend to prefer
// their own family's wording.
func DefaultJudge(baselineModel, candidateModel string) string {
	for _, judge := range judges {
		if IndependentJudge(judge, baselineModel, candidateModel) {
			return judge
		}
	}
	return judges[0]
}

// IndependentJudge reports whether the judge comes from another company than both versions.
func IndependentJudge(judge, baselineModel, candidateModel string) bool {
	company := modelCompany(judge)
	return company != modelCompany(baselineModel) && company != modelCompany(candidateModel)
}

// modelCompany is a model's provider, with Google Translate as Google's.
func modelCompany(model string) string {
	if model == googleTranslate {
		return "google"
	}
	return ModelProvider(model)
}
