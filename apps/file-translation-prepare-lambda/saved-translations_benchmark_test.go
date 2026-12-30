package main

import (
	"encoding/json"
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// Each operation prepares a job for two languages of a file with 10,000 strings that earlier jobs
// translated, but for some new ones. The memory holds the translations too.
func BenchmarkDatabasePrepareSavedTranslations(b *testing.B) {
	const stringCount = 10_000
	for _, newStrings := range []int{0, 100, stringCount} {
		b.Run(fmt.Sprintf("new=%d", newStrings), func(b *testing.B) {
			file := make(map[string]string, stringCount)
			for i := range stringCount {
				file[fmt.Sprintf("checkout.step.%05d", i)] = fmt.Sprintf("Save the changes to project %d before you close step %d", i, i%97)
			}
			content, err := json.Marshal(file)
			require.NoError(b, err)
			pool := integrationPool(b)
			f := seed(b, pool, string(content))
			fileID := f.projectFile(b, `[]`)
			mustExec(b, pool, `
insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
select $1, $2, $3, u.key, u.value, lower(u.value) from jsonb_each_text($4::jsonb) as u`, f.orgID, f.projectID, fileID, string(content))
			require.NoError(b, synctag.InTx(b.Context(), pool, synctag.Tags{ActorKind: synctag.System}, func(tx pgx.Tx) error {
				_, err := tx.Exec(b.Context(), `
insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance)
select $1, $2, k.id, l.locale, 'Traduction de ' || k.source_text, 'needs_review', 'translation_job'
from (select id, source_text, row_number() over (order by key) as n from project_translation_keys where project_id = $2) k
cross join (values ('fr-FR'), ('de-DE')) as l(locale)
where k.n > $3`, f.orgID, f.projectID, newStrings)
				return err
			}))
			mustExec(b, pool, `
insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, metadata)
select $1, 'en-US', t.target_locale, k.source_text, k.normalized_source_text, t.text, jsonb_build_object('segmentKey', k.key)
from project_translations t join project_translation_keys k on k.id = t.translation_key_id
where t.project_id = $2`, f.memoryID, f.projectID)
			mustExec(b, pool, `vacuum analyze project_translations, project_translation_keys, memory_entries`)
			for b.Loop() {
				jobID := f.job(b, nil)
				outcome, err := f.preparer.Prepare(b.Context(), pipeline.PrepareMessage{Version: 1, JobID: jobID, RunID: "ftp_" + uuid.NewString()}, false)
				require.NoError(b, err)
				require.Equal(b, outcomePrepared, outcome.Status, outcome.Reason)
				require.Equal(b, 2*newStrings, outcome.PendingCount)
			}
		})
	}
}
