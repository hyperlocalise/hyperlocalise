package projecttm

import (
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// Each operation is a later job saving 2,000 finished strings of a file whose 20,000 strings an
// earlier job translated. A repeated job finds nearly all of them unchanged.
func BenchmarkDatabaseProjectSaveTranslations(b *testing.B) {
	const (
		stored = 20_000
		saved  = 2_000
	)
	for _, changedPercent := range []int{0, 3, 100} {
		b.Run(fmt.Sprintf("changed=%d%%", changedPercent), func(b *testing.B) {
			scope := testenv.Seed(b, testenv.Options{Role: "admin"})
			projectID := scope.MustProject(b, "proj_"+uuid.NewString(), "Benchmark")
			exec := func(sql string, args ...any) {
				b.Helper()
				_, err := scope.Pool.Exec(b.Context(), sql, args...)
				require.NoError(b, err)
			}
			exec(`
				with file as (
					insert into repository_source_files (organization_id, project_id, source_path) values ($1, $2, $3) returning id
				)
				insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
				select $1, $2, file.id, 'checkout.step.' || n, 'Save the changes to project ' || n, 'save the changes to project ' || n
				from file, generate_series(0, $4::int - 1) n`, scope.OrganizationID, projectID, sourcePath, stored)
			save := func(job, count, changed int) {
				b.Helper()
				jobID := fmt.Sprintf("job_%s_%d", projectID, job)
				// Each job starts after the one before it saved.
				exec(`insert into jobs (id, organization_id, project_id, kind, input_payload, status, created_at)
					values ($1, $2, $3, 'translation', '{}', 'running', clock_timestamp())`, jobID, scope.OrganizationID, projectID)
				targets := make([]KeyText, count)
				for i := range targets {
					targets[i] = KeyText{Key: fmt.Sprintf("checkout.step.%d", i), Text: fmt.Sprintf("Enregistrez les modifications du projet %d", i)}
					if i < changed {
						targets[i].Text += " " + jobID
					}
				}
				result, err := PersistProjectTranslations(b.Context(), scope.Pool, PersistInput{
					OrganizationID: scope.OrganizationID, ProjectID: projectID, JobID: jobID, SourcePath: sourcePath,
					TargetLocale: "fr-FR", Targets: targets,
				})
				require.NoError(b, err)
				require.Empty(b, result.UnsavedKeys)
			}
			save(0, stored, 0)
			exec(`vacuum analyze project_translations, project_translation_keys, project_translation_revisions`)
			for job := 1; b.Loop(); job++ {
				save(job, saved, saved*changedPercent/100)
			}
			b.ReportMetric(float64(b.Elapsed().Milliseconds())/float64(b.N*saved/WriteBatchSize), "ms/batch")
		})
	}
}
