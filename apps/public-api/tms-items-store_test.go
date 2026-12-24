package main

import (
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/stretchr/testify/require"
)

func TestSourceFileUploadIdempotencyDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.store.objects = sourceFileObjects(t, &memorySourceBlobs{Store: memory.New()})
	upload := func(content, key string) sourceUpload {
		input := sourceUpload{
			ProjectID: f.project, SourcePath: "en.json", Filename: "en.json", ContentType: "application/json",
			Content: []byte(content),
		}
		input.Idempotency = &uploadIdempotency{Key: key, RequestHash: uploadRequestHash(input)}
		return input
	}
	versions := func() int {
		var n int
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM repository_source_file_versions WHERE project_id = $1`, f.project).Scan(&n))
		return n
	}

	first, err := f.store.uploadSourceFile(ctx, f.actor, upload(`{"a":"A"}`, "ci-run-1"))
	require.NoError(t, err)
	require.False(t, first.Replayed)

	retry, err := f.store.uploadSourceFile(ctx, f.actor, upload(`{"a":"A"}`, "ci-run-1"))
	require.NoError(t, err)
	require.True(t, retry.Replayed)
	require.Equal(t, first.ID, retry.ID)
	require.Equal(t, first.SourceFileVersionID, retry.SourceFileVersionID)
	require.Equal(t, first.SHA256, retry.SHA256)
	require.Equal(t, 1, versions())
	require.Len(t, f.activities(t, "file_uploaded"), 1)

	_, err = f.store.uploadSourceFile(ctx, f.actor, upload(`{"a":"B"}`, "ci-run-1"))
	require.ErrorIs(t, err, errIdempotencyKeyReused)

	// Without a key, the same content records a new version, as the web app does.
	plain := upload(`{"a":"A"}`, "")
	plain.Idempotency = nil
	_, err = f.store.uploadSourceFile(ctx, f.actor, plain)
	require.NoError(t, err)
	require.Equal(t, 2, versions())
}

func TestTMSItemsDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()

	t.Run("deletes a translation", func(t *testing.T) {
		item := f.createString(t, "", "delete.translation", "Hello", nil)
		_, err := f.store.putTranslation(ctx, f.actor, f.project, item.ID, "fr", translationWrite{Text: "Bonjour", Status: "approved"})
		require.NoError(t, err)

		restricted := f.actor
		restricted.Permissions = removePermission(f.actor.Permissions, "translations:approve")
		require.ErrorIs(t, f.store.deleteTranslation(ctx, restricted, f.project, item.ID, "fr"), errApprovalForbidden)

		require.NoError(t, f.store.deleteTranslation(ctx, f.actor, f.project, item.ID, "fr"))
		_, err = f.store.getStringTranslation(ctx, f.actor, f.project, item.ID, "fr")
		require.ErrorIs(t, err, errTranslationNotFound)
		require.ErrorIs(t, f.store.deleteTranslation(ctx, f.actor, f.project, item.ID, "fr"), errTranslationNotFound)
		require.ErrorIs(t, f.store.deleteTranslation(ctx, f.actor, f.project, uuid.NewString(), "fr"), errStringNotFound)
	})

	t.Run("deletes a source file with its strings", func(t *testing.T) {
		fileID := f.sourceFile(t, "web/en.json")
		item := f.createString(t, "web/en.json", "file.key", "Hi", nil)
		require.NoError(t, f.store.deleteSourceFile(ctx, f.actor, f.project, fileID))
		_, err := f.store.getString(ctx, f.actor, f.project, item.ID)
		require.ErrorIs(t, err, errStringNotFound)
		require.ErrorIs(t, f.store.deleteSourceFile(ctx, f.actor, f.project, fileID), errProjectSourceFileNotFound)
		require.ErrorIs(t, f.store.deleteSourceFile(ctx, f.actor, f.project, "not-a-uuid"), errProjectSourceFileNotFound)
	})

	t.Run("creates and deletes glossary terms", func(t *testing.T) {
		glossaryID := uuid.NewString()
		f.exec(t, `INSERT INTO glossaries (id, organization_id, name, source_locale, source, control_level)
			VALUES ($1, $2, 'Terms', 'en', 'native', 'org')`, glossaryID, f.actor.OrganizationID)

		_, err := f.store.createGlossaryTerm(ctx, f.actor, glossaryID, glossaryTermCreate{Locale: "fr", Term: "Panier", Status: "preferred"})
		require.ErrorIs(t, err, errGlossaryConceptNeedsTerm)

		source, err := f.store.createGlossaryTerm(ctx, f.actor, glossaryID, glossaryTermCreate{
			Locale: "en", Term: "Cart", Status: "preferred", Definition: "Items to buy",
		})
		require.NoError(t, err)
		require.Equal(t, "Items to buy", source.ConceptDefinition)

		target, err := f.store.createGlossaryTerm(ctx, f.actor, glossaryID, glossaryTermCreate{
			ConceptID: &source.ConceptID, Locale: "fr_FR", Term: "Panier", Status: "admitted", Forbidden: true,
		})
		require.NoError(t, err)
		require.Equal(t, source.ConceptID, target.ConceptID)
		require.Equal(t, "fr-FR", target.Locale)
		require.True(t, target.Forbidden)

		_, err = f.store.createGlossaryTerm(ctx, f.actor, glossaryID, glossaryTermCreate{
			ConceptID: &source.ConceptID, Locale: "fr-FR", Term: "Panier", Status: "preferred",
		})
		require.ErrorIs(t, err, errGlossaryTermExists)
		missing := uuid.NewString()
		_, err = f.store.createGlossaryTerm(ctx, f.actor, glossaryID, glossaryTermCreate{ConceptID: &missing, Locale: "de", Term: "Korb", Status: "preferred"})
		require.ErrorIs(t, err, errGlossaryConceptNotFound)

		terms, total, err := f.store.listGlossaryTerms(ctx, f.actor, glossaryID, glossaryTermFilters{Limit: 10})
		require.NoError(t, err)
		require.Equal(t, 2, total)
		require.Len(t, terms, 2)

		translator := f.actor
		translator.Role = "translator"
		require.ErrorIs(t, f.store.deleteGlossaryTerm(ctx, translator, glossaryID, source.ID), errGlossaryWriteForbidden)

		require.NoError(t, f.store.deleteGlossaryTerm(ctx, f.actor, glossaryID, source.ID))
		require.NoError(t, f.store.deleteGlossaryTerm(ctx, f.actor, glossaryID, target.ID))
		require.ErrorIs(t, f.store.deleteGlossaryTerm(ctx, f.actor, glossaryID, target.ID), errGlossaryTermNotFound)
		var concepts int
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM glossary_concepts WHERE glossary_id = $1`, glossaryID).Scan(&concepts))
		require.Zero(t, concepts, "the last term's delete removes its concept")
	})

	t.Run("creates, replaces and deletes memory entries", func(t *testing.T) {
		memoryID := f.attachTestMemory(t, "API memory", 0, true)
		input := memoryEntryCreate{SourceLocale: "en", TargetLocale: "fr", SourceText: "Save", TargetText: "Sauver", ReviewStatus: "approved"}
		entry, created, err := f.store.createMemoryEntry(ctx, f.actor, memoryID, input)
		require.NoError(t, err)
		require.True(t, created)
		require.Equal(t, "manual", entry.Provenance)

		input.TargetText, input.ReviewStatus = "Enregistrer", "pending"
		replaced, created, err := f.store.createMemoryEntry(ctx, f.actor, memoryID, input)
		require.NoError(t, err)
		require.False(t, created)
		require.Equal(t, entry.ID, replaced.ID)
		require.Equal(t, "Enregistrer", replaced.TargetText)
		require.Equal(t, "pending", replaced.ReviewStatus)

		input.Context = "toolbar"
		other, created, err := f.store.createMemoryEntry(ctx, f.actor, memoryID, input)
		require.NoError(t, err)
		require.True(t, created, "another context is another unit")
		require.NotEqual(t, entry.ID, other.ID)

		require.NoError(t, f.store.deleteMemoryEntry(ctx, f.actor, memoryID, entry.ID))
		require.ErrorIs(t, f.store.deleteMemoryEntry(ctx, f.actor, memoryID, entry.ID), errMemoryEntryNotFound)
		_, total, err := f.store.listMemoryEntries(ctx, f.actor, memoryID, memoryEntryFilters{Limit: 10})
		require.NoError(t, err)
		require.Equal(t, 1, total)

		f.exec(t, `UPDATE memories SET status = 'archived' WHERE id = $1`, memoryID)
		_, _, err = f.store.createMemoryEntry(ctx, f.actor, memoryID, input)
		require.ErrorIs(t, err, errMemoryArchived)
	})
}

func TestQADatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()

	settings, err := f.store.getProjectQASettings(ctx, f.actor, f.project)
	require.NoError(t, err)
	require.Equal(t, "off", settings.Cadence)
	require.Contains(t, string(settings.CheckPolicy), `"placeholder_mismatch":{"enabled":true`)

	_, _, runID, err := f.store.listQAFindings(ctx, f.actor, f.project, qaFindingFilters{Status: "open", Limit: 10})
	require.NoError(t, err)
	require.Empty(t, runID, "no scan yet")

	current := f.createString(t, "", "qa.current", "Hello {name}", nil)
	edited := f.createString(t, "", "qa.edited", "Bye", nil)
	_, err = f.store.putTranslation(ctx, f.actor, f.project, current.ID, "fr", translationWrite{Text: "Bonjour", Status: "draft"})
	require.NoError(t, err)
	_, err = f.store.putTranslation(ctx, f.actor, f.project, edited.ID, "fr", translationWrite{Text: "Au revoir", Status: "draft"})
	require.NoError(t, err)

	scoped, latest := uuid.NewString(), uuid.NewString()
	f.exec(t, `INSERT INTO translation_qa_runs (id, organization_id, project_id, trigger, status, summary, finding_count, error_count, completed_at, created_at)
		VALUES ($1, $3, $4, 'manual', 'succeeded', '{"byCheckType":{}}'::jsonb, 2, 2, now() - interval '1 hour', now() - interval '1 hour'),
			($2, $3, $4, 'manual', 'succeeded', '{"byCheckType":{},"scope":{"kind":"job"}}'::jsonb, 0, 0, now(), now())`,
		latest, scoped, f.actor.OrganizationID, f.project)
	f.exec(t, `INSERT INTO translation_qa_findings (run_id, organization_id, project_id, translation_key_id, key, target_locale,
			check_type, severity, category, message, source_text, target_text)
		VALUES ($1, $2, $3, $4, 'qa.current', 'fr', 'placeholder_mismatch', 'error', 'format', 'Missing {name}', 'Hello {name}', 'Bonjour'),
			($1, $2, $3, $5, 'qa.edited', 'fr', 'length', 'error', 'format', 'Too long', 'Bye', 'Old text')`,
		latest, f.actor.OrganizationID, f.project, current.ID, edited.ID)

	findings, total, runID, err := f.store.listQAFindings(ctx, f.actor, f.project, qaFindingFilters{Status: "open", Limit: 10})
	require.NoError(t, err)
	require.Equal(t, latest, runID, "the latest scan of the whole project, not the scoped one")
	require.Equal(t, 1, total)
	require.Equal(t, "qa.current", findings[0].Key)
	require.False(t, findings[0].Outdated)
	require.Equal(t, []string{}, findings[0].RelatedTokens)

	findings, total, _, err = f.store.listQAFindings(ctx, f.actor, f.project, qaFindingFilters{Status: "all", IncludeOutdated: true, Limit: 10})
	require.NoError(t, err)
	require.Equal(t, 2, total)
	require.Equal(t, "qa.edited", findings[1].Key)
	require.True(t, findings[1].Outdated, "its translation changed since the scan")

	_, total, _, err = f.store.listQAFindings(ctx, f.actor, f.project, qaFindingFilters{RunID: scoped, Status: "open", Limit: 10})
	require.NoError(t, err)
	require.Zero(t, total)
	_, _, _, err = f.store.listQAFindings(ctx, f.actor, f.project, qaFindingFilters{RunID: uuid.NewString(), Status: "open", Limit: 10})
	require.ErrorIs(t, err, errQARunNotFound)

	// A string without a translation has no translation row to compare the finding with.
	untranslated := f.createString(t, "", "qa.untranslated", "Thanks", nil)
	f.exec(t, `INSERT INTO translation_qa_findings (run_id, organization_id, project_id, translation_key_id, key, target_locale,
			check_type, severity, category, message, source_text, target_text)
		VALUES ($1, $2, $3, $4, 'qa.untranslated', 'fr', 'missing_translation', 'error', 'completeness', 'Not translated', 'Thanks', '')`,
		latest, f.actor.OrganizationID, f.project, untranslated.ID)
	missing := qaFindingFilters{Status: "open", CheckType: "missing_translation", Limit: 10}
	findings, _, _, err = f.store.listQAFindings(ctx, f.actor, f.project, missing)
	require.NoError(t, err)
	require.Len(t, findings, 1, "an untranslated string is still an error")
	require.False(t, findings[0].Outdated)
	_, err = f.store.putTranslation(ctx, f.actor, f.project, untranslated.ID, "fr", translationWrite{Text: "Merci", Status: "draft"})
	require.NoError(t, err)
	_, total, _, err = f.store.listQAFindings(ctx, f.actor, f.project, missing)
	require.NoError(t, err)
	require.Zero(t, total, "it is translated by now")

	runs, total, err := f.store.listQARuns(ctx, f.actor, f.project, 10, 0)
	require.NoError(t, err)
	require.Equal(t, 2, total)
	require.Equal(t, scoped, runs[0].ID)
	require.True(t, runs[0].Scoped)
	run, err := f.store.getQARun(ctx, f.actor, f.project, latest)
	require.NoError(t, err)
	require.Equal(t, 2, run.ErrorCount)
	_, err = f.store.getQARun(ctx, f.actor, f.project, "not-a-uuid")
	require.ErrorIs(t, err, errQARunNotFound)
}

func removePermission(permissions []string, drop string) []string {
	out := make([]string, 0, len(permissions))
	for _, permission := range permissions {
		if permission != drop {
			out = append(out, permission)
		}
	}
	return out
}
