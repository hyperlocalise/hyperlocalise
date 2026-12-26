package evals

import (
	"context"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/jackc/pgx/v5"
)

// loadExamples finds approved translations similar to each text, closest first. Entries for any
// string of the test set are left out: they hold the answers.
func loadExamples(ctx context.Context, db DB, projectID, testSetID, sourceLocale, targetLocale string, texts []string) ([][]promptctx.TranslationExample, error) {
	rows, err := db.Query(ctx, `select distinct normalized_source_text from eval_test_strings where test_set_id = $1::uuid`, testSetID)
	if err != nil {
		return nil, fmt.Errorf("read test set: %w", err)
	}
	answers, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("read test set: %w", err)
	}
	return projecttm.SimilarTranslations(ctx, db, projecttm.ExampleSearch{
		ProjectID: projectID, SourceLocale: sourceLocale, TargetLocale: targetLocale,
		Texts: texts, Limit: MaxExamples, LeaveOut: answers,
	})
}
