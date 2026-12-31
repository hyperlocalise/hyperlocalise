package projecttm

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// These tests run against a migrated database: set DATABASE_URL to one created for tests.
func integrationPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	return testenv.NewPool(t)
}

type seeded struct {
	orgID     string
	projectID string
	fileID    string
	memoryID  string
	jobID     string
	keyIDs    map[string]string
}

const sourcePath = "locales/en/app.json"

// seedProject makes a native project with one writable memory and a file whose keys are given
// (key → source text). Keys starting with "hidden" are hidden.
func seedProject(t *testing.T, pool *pgxpool.Pool, keys map[string]string) seeded {
	t.Helper()
	ctx := context.Background()
	s := seeded{keyIDs: map[string]string{}}
	require.NoError(t, pool.QueryRow(ctx, `insert into organizations (workos_organization_id, name) values ('wos_'||gen_random_uuid(), 'Project TM test') returning id::text`).Scan(&s.orgID))
	s.projectID = "proj_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:12]
	s.jobID = "job_" + s.projectID
	mustExec(t, pool, `insert into projects (id, organization_id, name, source_locale) values ($1, $2, 'TM test', 'en-US')`, s.projectID, s.orgID)
	mustExec(t, pool, `insert into jobs (id, organization_id, kind, input_payload, status) values ($1, $2::uuid, 'translation', '{}', 'running')`, s.jobID, s.orgID)
	require.NoError(t, pool.QueryRow(ctx, `insert into memories (organization_id, name) values ($1, 'Project memory') returning id::text`, s.orgID).Scan(&s.memoryID))
	mustExec(t, pool, `insert into project_memories (organization_id, project_id, memory_id, priority, writable) values ($1, $2, $3, 0, true)`, s.orgID, s.projectID, s.memoryID)
	require.NoError(t, pool.QueryRow(ctx, `insert into repository_source_files (organization_id, project_id, source_path) values ($1, $2, $3) returning id::text`, s.orgID, s.projectID, sourcePath).Scan(&s.fileID))
	for key, source := range keys {
		var id string
		require.NoError(t, pool.QueryRow(ctx, `
			insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, is_hidden)
			values ($1, $2, $3, $4, $5, $5, $6) returning id::text`,
			s.orgID, s.projectID, s.fileID, key, source, strings.HasPrefix(key, "hidden")).Scan(&id))
		s.keyIDs[key] = id
	}
	t.Cleanup(func() {
		bg := context.Background()
		_, _ = pool.Exec(bg, `delete from project_translation_revisions where project_id = $1`, s.projectID)
		_, _ = pool.Exec(bg, `select set_config('sync.actor_kind', 'system', false)`)
		_, _ = pool.Exec(bg, `delete from organizations where id = $1::uuid`, s.orgID)
		_, _ = pool.Exec(bg, `delete from jobs where id = $1`, s.jobID)
	})
	return s
}

func mustExec(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	_, err := pool.Exec(context.Background(), sql, args...)
	require.NoError(t, err, sql)
}

func addMemoryEntry(t *testing.T, pool *pgxpool.Pool, memoryID, source, target, segmentKey string) {
	t.Helper()
	metadata := `{}`
	if segmentKey != "" {
		metadata = `{"segmentKey":"` + segmentKey + `"}`
	}
	mustExec(t, pool, `
		insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, metadata)
		values ($1, 'en-US', 'fr-FR', $2, $3, $4, $5::jsonb)`,
		memoryID, source, memoryinterchange.NormalizeSourceText(source), target, metadata)
}

func addTranslation(t *testing.T, pool *pgxpool.Pool, s seeded, key, text, status string) {
	t.Helper()
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	_, err = tx.Exec(ctx, `select set_config('sync.actor_kind', 'system', true)`)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, `
		insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance)
		values ($1, $2, $3, 'fr-FR', $4, $5::project_translation_status, 'manual')`,
		s.orgID, s.projectID, s.keyIDs[key], text, status)
	require.NoError(t, err)
	require.NoError(t, tx.Commit(ctx))
}

// backdateTranslations dates every translation of the project but the except key two hours back.
func backdateTranslations(t *testing.T, pool *pgxpool.Pool, s seeded, except string) {
	t.Helper()
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	_, err = tx.Exec(ctx, `select set_config('sync.actor_kind', 'system', true)`)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, `
		update project_translations set updated_at = now() - interval '2 hours'
		where project_id = $1 and translation_key_id <> $2`, s.projectID, s.keyIDs[except])
	require.NoError(t, err)
	require.NoError(t, tx.Commit(ctx))
}

// addJobStrings writes the job's strings, as the prepare Lambda does before it prepares a language.
func addJobStrings(t *testing.T, pool *pgxpool.Pool, s seeded, entries []SourceEntry) {
	t.Helper()
	for i, entry := range entries {
		mustExec(t, pool, `insert into file_translation_strings (job_id, key, ordinal, source_text) values ($1, $2, $3, $4)`,
			s.jobID, entry.Key, i, entry.SourceText)
	}
}

func TestLoadUntranslated(t *testing.T) {
	pool := integrationPool(t)
	const twoWords = "Pay {now}"
	// Each string's source, French translation and status, and whether the job has it to do: with
	// custom placeholders, and without.
	cases := []struct {
		key, source, text, status string
		todo, todoWithoutPatterns bool
	}{
		{"approved", "Hi", "Salut", "approved", false, false},
		{"draft", "Hi", "Salut", "needs_review", false, false},
		{"rejected", "Hi", "Salut", "rejected", true, true},
		{"blank", "Hi", " \n", "draft", true, true},
		{"missing", "Hi", "", "", true, true},
		{"copied", "Sign in", " Sign in\n", "needs_review", true, true},
		{"copied.brand", "Hyperlocalise", "Hyperlocalise", "needs_review", false, false},
		{"copied.approved", "Sign in", "Sign in", "approved", false, false},
		{"hidden", "Hidden", "", "", false, false},
		{"broken", twoWords, "Payer", "needs_review", true, false},
		{"broken.approved", twoWords, "Payer", "approved", false, false},
		{"intact", twoWords, "{now} payer", "needs_review", false, false},
	}
	sources := map[string]string{}
	entries := []SourceEntry{}
	for _, tc := range cases {
		sources[tc.key] = tc.source
		entries = append(entries, SourceEntry{Key: tc.key, SourceText: tc.source})
	}
	s := seedProject(t, pool, sources)
	for _, tc := range cases {
		if tc.status != "" {
			addTranslation(t, pool, s, tc.key, tc.text, tc.status)
		}
	}
	entries = append(entries, SourceEntry{Key: "not.in.project", SourceText: "New"})
	addJobStrings(t, pool, s, entries)
	in := UntranslatedInput{
		OrganizationID: s.orgID, ProjectID: s.projectID, JobID: s.jobID, SourcePath: sourcePath, TargetLocale: "fr-FR", Entries: entries,
	}
	for name, patterns := range map[string][]string{"with placeholders": {`\{[a-z]+\}`}, "without": nil} {
		in.PlaceholderPatterns = patterns
		got, err := LoadUntranslated(t.Context(), pool, in)
		require.NoError(t, err)
		todo, kept := []SourceEntry{}, []string{}
		for i, tc := range cases {
			if tc.todo && patterns != nil || tc.todoWithoutPatterns {
				todo = append(todo, entries[i])
			} else {
				kept = append(kept, tc.key)
			}
		}
		require.Equal(t, append(todo, entries[len(cases)]), got.Entries, name)
		require.Equal(t, kept, got.KeptKeys, name)
		require.Empty(t, got.WaitingKeys, name)
	}

	// Another language has none of them, and neither has a file that is not in the project.
	in.TargetLocale = "de-DE"
	got, err := LoadUntranslated(t.Context(), pool, in)
	require.NoError(t, err)
	require.Equal(t, []string{"hidden"}, got.KeptKeys)
	in.TargetLocale, in.SourcePath = "fr-FR", "other.json"
	got, err = LoadUntranslated(t.Context(), pool, in)
	require.NoError(t, err)
	require.Equal(t, entries, got.Entries)
	require.Empty(t, got.KeptKeys)
}

func TestPrepareLocaleReusesMemoryAndProject(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	s := seedProject(t, pool, map[string]string{
		"home.title": "Hello", "greeting": "Hello", "fuzzy": "Welcome back to the app",
		"saved": "Saved text", "saved.twice": "Saved twice", "approved": "Approved text", "retry": "Sign in now", "new": "Brand new string",
	})
	addMemoryEntry(t, pool, s.memoryID, "Hello", "Bonjour", "")
	addMemoryEntry(t, pool, s.memoryID, "Hello", "Salut (titre)", "home.title")
	// The unit with no context is the newest, so it fills the string with another key.
	mustExec(t, pool, `update memory_entries set updated_at = now() - interval '1 hour' where memory_id = $1 and target_text = 'Salut (titre)'`, s.memoryID)
	addMemoryEntry(t, pool, s.memoryID, "Welcome back to the app!", "Bon retour dans l'app !", "")
	addMemoryEntry(t, pool, s.memoryID, "Sign in now", "Connectez-vous", "")
	addTranslation(t, pool, s, "saved", "Texte enregistré", "needs_review")
	// An earlier job saved this text in the project and in the memory.
	addMemoryEntry(t, pool, s.memoryID, "Saved twice", "Enregistré deux fois", "")
	addTranslation(t, pool, s, "saved.twice", "Enregistré deux fois", "needs_review")
	addTranslation(t, pool, s, "approved", "Texte approuvé", "approved")
	addTranslation(t, pool, s, "retry", "Sign in now", "needs_review")

	entries := []SourceEntry{
		{"home.title", "Hello"},
		{"greeting", "Hello"},
		{"fuzzy", "Welcome back to the app"},
		{"saved", "Saved text"},
		{"saved.twice", "Saved twice"},
		{"approved", "Approved text"},
		{"retry", "Sign in now"},
		{"new", "Brand new string"},
	}
	addJobStrings(t, pool, s, entries)
	policy := nativeproject.Pretranslation{MemoryThreshold: 80, ConfirmExactMatches: true, LockExactMatches: true, AIFill: true}
	result, err := PrepareLocale(ctx, pool, PrepareInput{
		OrganizationID: s.orgID, ProjectID: s.projectID, JobID: s.jobID, SourceLocale: "en-US", TargetLocale: "fr-FR",
		RepositorySourcePath: sourcePath, Policy: policy, Entries: entries,
	})
	require.NoError(t, err)
	byKey := map[string]Prefill{}
	for _, prefill := range result.Strings {
		byKey[prefill.Key] = prefill
	}
	require.Equal(t, "Salut (titre)", byKey["home.title"].Text)
	require.Equal(t, InContextMatchScore, *byKey["home.title"].TMScore)
	require.True(t, byKey["home.title"].Approved && byKey["home.title"].Locked)
	require.Equal(t, "Bonjour", byKey["greeting"].Text)
	require.Equal(t, OriginMemory, byKey["greeting"].Origin)
	require.Equal(t, "Bon retour dans l'app !", byKey["fuzzy"].Text)
	require.Less(t, *byKey["fuzzy"].TMScore, ExactMatchScore)
	require.False(t, byKey["fuzzy"].Approved, "fuzzy matches are not confirmed")
	require.Equal(t, "Connectez-vous", byKey["retry"].Text, "a same-as-source draft gives way to the memory")
	require.Equal(t, OriginMemory, byKey["retry"].Origin)
	require.True(t, byKey["new"].Pending())
	require.Equal(t, []string{"saved", "saved.twice", "approved"}, result.KeptKeys)
	require.Len(t, result.Strings, 5, "what is translated is left out")
	require.Len(t, result.AnalysisScores, 5)
	require.Equal(t, 100, result.AnalysisScores["greeting"])
	require.False(t, result.MatchingUnavailable)

	// Memory reuse off: the memory is still matched for Reports.
	result, err = PrepareLocale(ctx, pool, PrepareInput{
		OrganizationID: s.orgID, ProjectID: s.projectID, JobID: s.jobID, SourceLocale: "en-US", TargetLocale: "fr-FR",
		IgnoreTranslationMemory: true, Policy: policy, Entries: entries,
	})
	require.NoError(t, err)
	require.Len(t, result.Strings, len(entries), "a file outside the project has no translations")
	for _, prefill := range result.Strings {
		require.True(t, prefill.Pending(), prefill.Key)
	}
	require.Equal(t, 100, result.AnalysisScores["greeting"])
}

func TestPersistProjectTranslations(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	s := seedProject(t, pool, map[string]string{
		"a": "A text", "b": "B text", "kept": "Kept text", "locked": "Locked text", "hidden.x": "Hidden",
		"blank": "Blank", "edited": "Edited text",
	})
	addTranslation(t, pool, s, "b", "ancien B", "needs_review")
	addTranslation(t, pool, s, "kept", "Approuvé", "approved")
	addTranslation(t, pool, s, "locked", "Verrouillé", "needs_review")
	addTranslation(t, pool, s, "edited", "Tapé à la main", "draft")
	// The job started an hour ago. Every translation but "edited" is older: someone typed
	// "edited" while the job ran, so the job leaves it.
	mustExec(t, pool, `update jobs set created_at = now() - interval '1 hour' where id = $1`, s.jobID)
	backdateTranslations(t, pool, s, "edited")
	mustExec(t, pool, `insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id) values ($1, $2, 'fr-FR', $3)`, s.orgID, s.projectID, s.keyIDs["locked"])

	in := PersistInput{
		OrganizationID: s.orgID, ProjectID: s.projectID, JobID: s.jobID, SourcePath: sourcePath, TargetLocale: "fr-FR",
		Targets: []KeyText{
			{"a", "Texte A"},
			{"b", "Texte B"},
			{"kept", "Écrasé"},
			{"locked", "Écrasé"},
			{"hidden.x", "Caché"},
			{"blank", "  "},
			{"unknown", "Inconnu"},
			{"edited", "Écrasé"},
		},
		ApprovedKeys: []string{"a", "locked"},
		LockKeys:     []string{"a", "b", "locked"},
		MemoryKeys:   []string{"a"},
	}
	result, err := PersistProjectTranslations(ctx, pool, in)
	require.NoError(t, err)
	require.True(t, result.FileFound)
	require.Equal(t, 7, result.MatchedKeyCount)
	require.Equal(t, 2, result.SavedCount)
	require.Equal(t, 1, result.LockedCount)
	left := []string{"kept", "locked", "hidden.x", "blank", "unknown", "edited"}
	require.Equal(t, left, result.UnsavedKeys)

	type row struct{ text, status, origin, provenance string }
	read := func(key string) row {
		var r row
		require.NoError(t, pool.QueryRow(ctx, `select text, status::text, origin::text, provenance::text from project_translations where translation_key_id = $1 and target_locale = 'fr-FR'`, s.keyIDs[key]).Scan(&r.text, &r.status, &r.origin, &r.provenance))
		return r
	}
	require.Equal(t, row{"Texte A", "approved", "memory", "translation_job"}, read("a"))
	require.Equal(t, row{"Texte B", "needs_review", "machine", "translation_job"}, read("b"))
	require.Equal(t, row{"Approuvé", "approved", "unknown", "manual"}, read("kept"))
	require.Equal(t, row{"Verrouillé", "needs_review", "unknown", "manual"}, read("locked"))
	require.Equal(t, row{"Tapé à la main", "draft", "unknown", "manual"}, read("edited"))

	var revisions, baselines int
	require.NoError(t, pool.QueryRow(ctx, `select count(*) filter (where operation_id = $2), count(*) filter (where operation_id is null) from project_translation_revisions where project_id = $1`, s.projectID, "job:"+s.jobID).Scan(&revisions, &baselines))
	require.Equal(t, 2, revisions)
	require.Equal(t, 1, baselines, "b's earlier text is kept as a baseline")

	var events int
	require.NoError(t, pool.QueryRow(ctx, `select count(*) from organization_activity_events where organization_id = $1 and event_type = 'string_segment_translation_updated' and actor_kind = 'agent' and payload->>'jobId' = $2`, s.orgID, s.jobID).Scan(&events))
	require.Equal(t, 2, events)

	var locks int
	require.NoError(t, pool.QueryRow(ctx, `select count(*) from project_cat_segment_locks where project_id = $1 and external_string_id = $2`, s.projectID, s.keyIDs["a"]).Scan(&locks))
	require.Equal(t, 1, locks)

	// A retry changes nothing and records nothing more.
	result, err = PersistProjectTranslations(ctx, pool, in)
	require.NoError(t, err)
	require.Equal(t, 0, result.SavedCount)
	require.Equal(t, left, result.UnsavedKeys, "a, approved and locked by the job itself, is still its work")
	require.NoError(t, pool.QueryRow(ctx, `select count(*) from organization_activity_events where organization_id = $1 and payload->>'jobId' = $2`, s.orgID, s.jobID).Scan(&events))
	require.Equal(t, 2, events)

	// A person who approves the job's text leaves it the job's; one who changes it does not.
	write := func(sql string) {
		t.Helper()
		require.NoError(t, synctag.InTx(ctx, pool, synctag.Tags{ActorKind: synctag.System}, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, sql, s.keyIDs["b"])
			return err
		}))
	}
	write(`update project_translations set status = 'approved', reviewed_at = now(), updated_at = now() where translation_key_id = $1`)
	result, err = PersistProjectTranslations(ctx, pool, in)
	require.NoError(t, err)
	require.Equal(t, left, result.UnsavedKeys)
	write(`update project_translations set status = 'draft', provenance = 'manual', text = 'B corrigé', updated_at = now() where translation_key_id = $1`)
	result, err = PersistProjectTranslations(ctx, pool, in)
	require.NoError(t, err)
	require.Equal(t, append([]string{"b"}, left...), result.UnsavedKeys)
	require.Equal(t, "B corrigé", read("b").text)

	result, err = PersistProjectTranslations(ctx, pool, PersistInput{OrganizationID: s.orgID, ProjectID: s.projectID, JobID: s.jobID, SourcePath: "missing.json", TargetLocale: "fr-FR", Targets: in.Targets})
	require.NoError(t, err)
	require.False(t, result.FileFound)
	require.Empty(t, result.UnsavedKeys)
}

func TestPersistMemoryEntries(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	s := seedProject(t, pool, map[string]string{"a": "Hello", "hidden.b": "Bye"})
	addMemoryEntry(t, pool, s.memoryID, "Approved source", "Approuvé", "approved.key")

	in := MemoryPersistInput{
		ProjectID: s.projectID, JobID: s.jobID, SourceLocale: "en-US", TargetLocale: "fr-FR",
		SourcePath: sourcePath, SourceFileHash: "hash",
		Strings: []MemoryString{
			{"a", "Hello", "Bonjour"},
			{"hidden.b", "Bye", "Au revoir"},
			{"approved.key", "Approved source", "Écrasé"},
			{"blank", "Blank", " "},
			{"long", strings.Repeat("x", 2001), "y"},
		},
	}
	written, err := PersistMemoryEntries(ctx, pool, in)
	require.NoError(t, err)
	require.Equal(t, 1, written)

	var provenance, status, externalKey, target string
	require.NoError(t, pool.QueryRow(ctx, `select provenance, review_status, external_key, target_text from memory_entries where memory_id = $1 and source_text = 'Hello'`, s.memoryID).Scan(&provenance, &status, &externalKey, &target))
	require.Equal(t, "file_job", provenance)
	require.Equal(t, "pending", status)
	require.Equal(t, s.jobID+":fr-FR:a", externalKey)
	require.Equal(t, "Bonjour", target)
	require.NoError(t, pool.QueryRow(ctx, `select target_text from memory_entries where memory_id = $1 and source_text = 'Approved source'`, s.memoryID).Scan(&target))
	require.Equal(t, "Approuvé", target, "approved units are never overwritten")

	// A job on a branch goes by the branch's hidden keys, not main's.
	var branchFileID, versionID string
	require.NoError(t, pool.QueryRow(ctx, `insert into repository_source_files (organization_id, project_id, source_path, branch_name) values ($1, $2, $3, 'release') returning id::text`, s.orgID, s.projectID, sourcePath).Scan(&branchFileID))
	mustExec(t, pool, `
		insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, is_hidden)
		values ($1, $2, $3, 'a', 'Hello', 'Hello', true)`, s.orgID, s.projectID, branchFileID)
	hidden, err := hiddenKeys(ctx, pool, s.projectID, s.jobID, sourcePath, []string{"a", "hidden.b"})
	require.NoError(t, err)
	require.Contains(t, hidden, "hidden.b")
	require.NotContains(t, hidden, "a")
	storedFileID := "file_" + s.projectID
	mustExec(t, pool, `insert into stored_files (id, organization_id, project_id, role, source_kind, storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256)
		values ($1, $2, $3, 'source', 'repository_file', 'primary', $1, $1, 'messages.json', 'application/json', 2, 'deadbeef')`, storedFileID, s.orgID, s.projectID)
	require.NoError(t, pool.QueryRow(ctx, `
		insert into repository_source_file_versions (organization_id, project_id, repository_source_file_id, stored_file_id, source_path)
		values ($1, $2, $3, $4, $5) returning id::text`, s.orgID, s.projectID, branchFileID, storedFileID, sourcePath).Scan(&versionID))
	mustExec(t, pool, `insert into translation_job_details (job_id, type, source_file_version_id) values ($1, 'file', $2::uuid)`, s.jobID, versionID)
	hidden, err = hiddenKeys(ctx, pool, s.projectID, s.jobID, sourcePath, []string{"a", "hidden.b"})
	require.NoError(t, err)
	require.Contains(t, hidden, "a")
	require.NotContains(t, hidden, "hidden.b")
	mustExec(t, pool, `delete from translation_job_details where job_id = $1`, s.jobID)

	// A project with no memory gets its own.
	mustExec(t, pool, `delete from project_memories where project_id = $1`, s.projectID)
	written, err = PersistMemoryEntries(ctx, pool, in)
	require.NoError(t, err)
	require.Equal(t, 2, written)
	var attached int
	require.NoError(t, pool.QueryRow(ctx, `select count(*) from project_memories where project_id = $1 and writable`, s.projectID).Scan(&attached))
	require.Equal(t, 1, attached)

	// Only read-only memories: nothing is written.
	mustExec(t, pool, `update project_memories set writable = false where project_id = $1`, s.projectID)
	written, err = PersistMemoryEntries(ctx, pool, in)
	require.NoError(t, err)
	require.Zero(t, written)
}

func TestLoadPretranslation(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	s := seedProject(t, pool, nil)
	mustExec(t, pool, `update projects set pretranslation_memory_threshold = 85, pretranslation_confirm_exact_matches = true where id = $1`, s.projectID)
	policy, err := LoadPretranslation(ctx, pool, s.orgID, s.projectID)
	require.NoError(t, err)
	require.Equal(t, nativeproject.Pretranslation{MemoryThreshold: 85, ConfirmExactMatches: true, AIFill: true}, policy)
	policy, err = LoadPretranslation(ctx, pool, s.orgID, "missing")
	require.NoError(t, err)
	require.Equal(t, nativeproject.DefaultPretranslation(), policy)
}

func TestMatchMemoryOutOfTimeReusesExactMatchesOnly(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	s := seedProject(t, pool, map[string]string{"a": "Hello", "b": "Welcome back to the app"})
	addMemoryEntry(t, pool, s.memoryID, "Hello", "Bonjour", "")
	addMemoryEntry(t, pool, s.memoryID, "Welcome back to the app!", "Bon retour !", "")
	result, err := MatchMemory(ctx, pool, MemoryInput{
		ProjectID: s.projectID, SourceLocale: "en-US", TargetLocale: "fr-FR",
		Entries: []SourceEntry{{"a", "Hello"}, {"b", "Welcome back to the app"}},
		Reuse:   true, Threshold: 80, MatchBudget: time.Nanosecond,
	})
	require.NoError(t, err)
	require.True(t, result.MatchingUnavailable)
	require.Empty(t, result.AnalysisScores)
	require.Equal(t, map[string]string{"a": "Bonjour"}, result.Prefilled)
}

func TestMatchMemoryTakesTheMatchPenaltyOff(t *testing.T) {
	pool := integrationPool(t)
	s := seedProject(t, pool, map[string]string{"exact": "Save your changes", "close": "Delete this file now", "only": "Open the settings"})
	oldMemory := uuid.NewString()
	mustExec(t, pool, `insert into memories (id, organization_id, name) values ($1, $2, 'Old TM')`, oldMemory, s.orgID)
	mustExec(t, pool, `insert into project_memories (organization_id, project_id, memory_id, priority, match_penalty) values ($1, $2, $3, -1, 20)`,
		s.orgID, s.projectID, oldMemory)
	addMemoryEntry(t, pool, oldMemory, "Save your changes", "ancien", "")
	addMemoryEntry(t, pool, s.memoryID, "Save your changes", "actuel", "")
	// The old memory holds the text itself, but the current one's near match beats it.
	addMemoryEntry(t, pool, oldMemory, "Delete this file now", "ancien exact", "close")
	addMemoryEntry(t, pool, s.memoryID, "Delete this file now!", "actuel proche", "")
	addMemoryEntry(t, pool, oldMemory, "Open the settings", "ancien seul", "")

	in := MemoryInput{
		ProjectID: s.projectID, SourceLocale: "en-US", TargetLocale: "fr-FR", Reuse: true, Threshold: 75,
		Entries: []SourceEntry{{"exact", "Save your changes"}, {"close", "Delete this file now"}, {"only", "Open the settings"}},
	}
	result, err := MatchMemory(t.Context(), pool, in)
	require.NoError(t, err)
	require.Equal(t, map[string]string{"exact": "actuel", "close": "actuel proche", "only": "ancien seul"}, result.Prefilled)
	require.Equal(t, map[string]int{"exact": 100, "close": 95, "only": 80}, result.Scores)
	for key, id := range result.EntryIDs {
		var text string
		require.NoError(t, pool.QueryRow(t.Context(), `select target_text from memory_entries where id = $1`, id).Scan(&text))
		require.Equal(t, result.Prefilled[key], text, "the entry a string was filled from")
	}
	require.Len(t, result.EntryIDs, 3)
	require.Equal(t, map[string]int{"exact": 100, "close": 95, "only": 80}, result.AnalysisScores, "Reports counts the lowered score")

	in.Threshold = 85
	result, err = MatchMemory(t.Context(), pool, in)
	require.NoError(t, err)
	require.NotContains(t, result.Prefilled, "only", "the lowered score is under the threshold")

	exact, err := ExactMemoryIDs(t.Context(), pool, s.projectID)
	require.NoError(t, err)
	require.Equal(t, []string{s.memoryID}, exact)
}

func TestStringsWaitingForSourceReviewAreHeld(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	s := seedProject(t, pool, map[string]string{"approved": "Hello", "waiting": "Hello", "translated": "Welcome", "copied": "Sign in now"})
	mustExec(t, pool, `update projects set source_review_required = true where id = $1`, s.projectID)
	mustExec(t, pool, `update project_translation_keys set source_approved_at = now() where id = $1`, s.keyIDs["approved"])
	addMemoryEntry(t, pool, s.memoryID, "Hello", "Bonjour", "")
	addTranslation(t, pool, s, "translated", "Bienvenue", "needs_review")
	addTranslation(t, pool, s, "copied", "Sign in now", "needs_review")

	entries := []SourceEntry{{Key: "approved", SourceText: "Hello"}, {Key: "waiting", SourceText: "Hello"}, {Key: "translated", SourceText: "Welcome"}, {Key: "copied", SourceText: "Sign in now"}}
	addJobStrings(t, pool, s, entries)
	policy := nativeproject.DefaultPretranslation()
	result, err := PrepareLocale(ctx, pool, PrepareInput{
		OrganizationID: s.orgID, ProjectID: s.projectID, JobID: s.jobID, RepositorySourcePath: sourcePath,
		SourceLocale: "en-US", TargetLocale: "fr-FR", Policy: policy,
		Entries: entries,
	})
	require.NoError(t, err)
	require.Equal(t, "Bonjour", result.Strings[0].Text)
	require.False(t, result.Strings[0].Held)
	require.True(t, result.Strings[1].Held, "nothing fills a string whose source text waits")
	require.Equal(t, []string{"translated", "copied"}, result.KeptKeys, "a draft is not translated again before the review")

	saved, err := PersistProjectTranslations(ctx, pool, PersistInput{
		OrganizationID: s.orgID, ProjectID: s.projectID, JobID: s.jobID, SourcePath: sourcePath, TargetLocale: "fr-FR",
		Targets: []KeyText{{"approved", "Bonjour"}, {"waiting", "Bonjour"}, {"translated", "Nouveau"}},
	})
	require.NoError(t, err)
	require.Equal(t, 1, saved.SavedCount)
	require.Equal(t, []string{"waiting", "translated"}, saved.UnsavedKeys)
}

func TestSimilarTranslations(t *testing.T) {
	pool := integrationPool(t)
	s := seedProject(t, pool, nil)
	attach := func(status, reference string) string {
		var id string
		require.NoError(t, pool.QueryRow(t.Context(), `insert into memories (organization_id, name, status) values ($1, 'Other', $2::asset_status) returning id::text`, s.orgID, status).Scan(&id))
		mustExec(t, pool, `insert into project_memories (organization_id, project_id, memory_id, priority, writable) values ($1, $2, $3, 1, false)`, s.orgID, s.projectID, id)
		addMemoryEntry(t, pool, id, "Order number is new", reference, "")
		return id
	}
	addMemoryEntry(t, pool, s.memoryID, "Order number is new", "Le numéro de commande est nouveau", "")
	addMemoryEntry(t, pool, s.memoryID, "Order number is", "Le numéro de commande est", "")
	addMemoryEntry(t, pool, s.memoryID, "Unrelated greeting", "Bonjour", "")
	addMemoryEntry(t, pool, s.memoryID, "Order number is draft", "BROUILLON", "")
	mustExec(t, pool, `update memory_entries set review_status = 'draft' where memory_id = $1 and target_text = 'BROUILLON'`, s.memoryID)
	attach("archived", "ARCHIVÉ")
	attach("active", "Le numéro de commande est nouveau") // The same pair is shown once.

	search := ExampleSearch{
		ProjectID: s.projectID, SourceLocale: "en-US", TargetLocale: "fr-FR",
		Texts: []string{"Order number is newer", "Nothing alike"}, Limit: JobExamples,
	}
	newest := promptctx.TranslationExample{Source: "Order number is new", Target: "Le numéro de commande est nouveau", Score: 90}
	shorter := promptctx.TranslationExample{Source: "Order number is", Target: "Le numéro de commande est", Score: 71}
	found, err := SimilarTranslations(t.Context(), pool, search)
	require.NoError(t, err)
	require.Equal(t, [][]promptctx.TranslationExample{{newest, shorter}, nil}, found)

	limited := search
	limited.Limit = 1
	found, err = SimilarTranslations(t.Context(), pool, limited)
	require.NoError(t, err)
	require.Equal(t, [][]promptctx.TranslationExample{{newest}, nil}, found)

	without := search
	without.LeaveOut = []string{memoryinterchange.NormalizeSourceText("Order number is new")}
	found, err = SimilarTranslations(t.Context(), pool, without)
	require.NoError(t, err)
	require.Equal(t, [][]promptctx.TranslationExample{{shorter}, nil}, found)

	other := search
	other.TargetLocale = "de-DE"
	found, err = SimilarTranslations(t.Context(), pool, other)
	require.NoError(t, err)
	require.Equal(t, [][]promptctx.TranslationExample{nil, nil}, found)
}
