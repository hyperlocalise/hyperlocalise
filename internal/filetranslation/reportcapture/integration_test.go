package reportcapture

import (
	"context"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	"github.com/jackc/pgx/v5/pgxpool"
)

// These tests run against a migrated database: set DATABASE_URL to one created for tests. The
// expected rows are what the web app's captureAnalysis and captureCompletions write for the same
// strings and memory.
func integrationPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if url == "" {
		t.Skip("set DATABASE_URL to run Reports capture database tests")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

type fixture struct {
	orgID, projectID, memoryID, jobID string
}

func seed(t *testing.T, pool *pgxpool.Pool) fixture {
	t.Helper()
	ctx := context.Background()
	var f fixture
	if err := pool.QueryRow(ctx, `insert into organizations (workos_organization_id, name) values ('wos_'||gen_random_uuid(), 'Reports capture test') returning id::text`).Scan(&f.orgID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, sql := range []string{
			`delete from reporting_summary_strings where organization_id = $1::uuid`,
			`delete from reporting_activity where organization_id = $1::uuid`,
			`delete from reporting_analyses where organization_id = $1::uuid`,
			`delete from reporting_workspaces where organization_id = $1::uuid`,
			`delete from jobs where organization_id = $1::uuid`,
			`delete from organizations where id = $1::uuid`,
		} {
			mustExec(t, pool, sql, f.orgID)
		}
	})
	suffix := strings.ReplaceAll(f.orgID[:8], "-", "")
	f.projectID, f.jobID = "proj_capture_"+suffix, "job_capture_"+suffix
	mustExec(t, pool, `insert into projects (id, organization_id, name) values ($1, $2::uuid, 'p')`, f.projectID, f.orgID)
	if err := pool.QueryRow(ctx, `insert into memories (organization_id, name) values ($1::uuid, 'm') returning id::text`, f.orgID).Scan(&f.memoryID); err != nil {
		t.Fatal(err)
	}
	mustExec(t, pool, `insert into project_memories (organization_id, project_id, memory_id) values ($1::uuid, $2, $3::uuid)`, f.orgID, f.projectID, f.memoryID)
	for _, entry := range [][3]string{
		{"Hello world", "Bonjour le monde", `{"segmentKey":"greet"}`},
		{"Save changes", "Enregistrer", `{"segmentKey":"save"}`},
		{"Ten key", "Dix", `{}`},
	} {
		mustExec(t, pool, `insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, metadata)
			values ($1::uuid, 'en-US', 'fr-FR', $2, $2, $3, $4::jsonb)`, f.memoryID, entry[0], entry[1], entry[2])
	}
	mustExec(t, pool, `insert into jobs (id, organization_id, project_id, kind, input_payload, status) values ($1, $2::uuid, $3, 'translation', '{}', 'running')`, f.jobID, f.orgID, f.projectID)
	return f
}

func mustExec(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

var (
	firstRun = []Entry{
		{"greet", "Hello world"},
		{"hi", "Hello world"},
		{"save2", "Save change"},
		{"10", "Ten key"},
		{"2", "Two key"},
		{"fresh", "Something totally different here"},
		{"tagged", "<b>Bold</b> {count, plural, one {# file} other {# files}}"},
	}
	secondRun = withTexts(firstRun, map[string]string{"save2": "Save the changes now", "hi": "Hello there"})
)

func withTexts(entries []Entry, texts map[string]string) []Entry {
	out := make([]Entry, len(entries))
	for i, entry := range entries {
		out[i] = entry
		if text, ok := texts[entry.Key]; ok {
			out[i].SourceText = text
		}
	}
	return out
}

func analyse(t *testing.T, pool *pgxpool.Pool, f fixture, entries []Entry) []SummaryMark {
	t.Helper()
	ctx := context.Background()
	texts := make([]string, len(entries))
	for i, entry := range entries {
		texts[i] = entry.SourceText
	}
	matches, err := memorymatch.MatchScope(ctx, pool, memorymatch.Scope{MemoryIDs: []string{f.memoryID}, SourceLocale: "en-US", TargetLocale: "fr-FR"}, texts, memorymatch.ScopeOptions{})
	if err != nil {
		t.Fatal(err)
	}
	marks, err := CaptureAnalysis(ctx, pool, AnalysisInput{
		OrganizationID: f.orgID, ProjectID: f.projectID, JobID: f.jobID, SourceLocale: "en-US", TargetLocale: "fr-FR",
		Entries: entries, MemoryIDs: []string{f.memoryID}, Scores: ScoresFromMatches(matches.Matches),
	})
	if err != nil {
		t.Fatal(err)
	}
	return marks
}

func analysisRows(t *testing.T, pool *pgxpool.Pool, jobID string) string {
	t.Helper()
	var out string
	if err := pool.QueryRow(context.Background(), `select coalesce(string_agg(format('%s %s %s/%s %s %s %s', segment_id, words, characters, characters_with_spaces,
			coalesce(match_score::text, '-'), bucket, case when is_current then 'current' else 'old' end), E'\n' order by segment_id, is_current), '')
		from reporting_analyses where job_id = $1`, jobID).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestCaptureAnalysisRecordsBandsOnceAndSupersedesChangedTexts(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)

	marks := analyse(t, pool, f, firstRun)
	if len(marks) == 0 {
		t.Fatal("first capture marked no strings")
	}
	first := analysisRows(t, pool, f.jobID)
	// "hi" is a copy of "greet": the first copy in object order ("2" and "10" come first) is the
	// string, the second a repetition.
	want := strings.Join([]string{
		"10 2 6/7 100 100 current",
		"2 2 6/7 71 50-74 current",
		"fresh 4 29/32 0 new current",
		"greet 2 10/11 101 101 current",
		"hi 2 10/11 100 repetition current",
		"save2 2 10/11 91 85-94 current",
		"tagged 3 13/15 0 new current",
	}, "\n")
	if first != want {
		t.Fatalf("first run rows:\n%s\nwant:\n%s", first, want)
	}
	// A retried capture writes the same rows.
	analyse(t, pool, f, firstRun)
	if again := analysisRows(t, pool, f.jobID); again != first {
		t.Fatalf("retry changed rows:\n%s", again)
	}

	analyse(t, pool, f, secondRun)
	want = strings.Join([]string{
		"10 2 6/7 100 100 current",
		"2 2 6/7 71 50-74 current",
		"fresh 4 29/32 0 new current",
		"greet 2 10/11 101 101 current",
		"hi 2 10/11 100 repetition old",
		"hi 2 10/11 54 50-74 current",
		"save2 2 10/11 91 85-94 old",
		"save2 4 17/20 60 50-74 current",
		"tagged 3 13/15 0 new current",
	}, "\n")
	if got := analysisRows(t, pool, f.jobID); got != want {
		t.Fatalf("second run rows:\n%s\nwant:\n%s", got, want)
	}

	var queued int
	var started bool
	if err := pool.QueryRow(context.Background(), `select (select count(distinct segment_id) from reporting_summary_strings where organization_id = $1::uuid and project_id = $2),
		exists (select 1 from reporting_workspaces where organization_id = $1::uuid)`, f.orgID, f.projectID).Scan(&queued, &started); err != nil {
		t.Fatal(err)
	}
	if queued != len(firstRun) || !started {
		t.Fatalf("marked strings = %d, reporting started = %v", queued, started)
	}
}

func TestCaptureAnalysisWithoutMemoryAndInsideACallersTransaction(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer rollback(ctx, tx)
	if _, err := CaptureAnalysis(ctx, tx, AnalysisInput{
		OrganizationID: f.orgID, ProjectID: f.projectID, JobID: f.jobID, SourceLocale: "en-US", TargetLocale: "de-DE",
		Entries: []Entry{{"a", "Hello"}, {"b", "Hello"}}, WithoutMemory: true,
	}); err != nil {
		t.Fatal(err)
	}
	// Nothing is visible outside the caller's transaction until it commits.
	if got := analysisRows(t, pool, f.jobID); got != "" {
		t.Fatalf("rows before commit: %q", got)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if got, want := analysisRows(t, pool, f.jobID), "a 1 5/5 - unavailable current\nb 1 5/5 - repetition current"; got != want {
		t.Fatalf("rows:\n%s\nwant:\n%s", got, want)
	}
}

func TestCaptureAnalysisSkipsAnotherTMSJob(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	mustExec(t, pool, `insert into external_job_details (job_id, organization_id, provider_kind, external_job_id, external_status)
		select $1, $2::uuid, (enum_range(null::`+providerKindType(t, pool)+`))[1], 'x', 'open'`, f.jobID, f.orgID)
	marks := analyse(t, pool, f, firstRun)
	if len(marks) != 0 || analysisRows(t, pool, f.jobID) != "" {
		t.Fatalf("recorded another TMS's job: %v", marks)
	}
}

func providerKindType(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	var name string
	if err := pool.QueryRow(context.Background(), `select udt_name from information_schema.columns where table_name = 'external_job_details' and column_name = 'provider_kind'`).Scan(&name); err != nil {
		t.Fatal(err)
	}
	return name
}

func TestCaptureFileCompletionsRecordsEachStringOnce(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	analyse(t, pool, f, secondRun)
	sources := map[string]string{}
	for _, entry := range secondRun {
		sources[entry.Key] = entry.SourceText
	}
	in := FileCompletionsInput{
		OrganizationID: f.orgID, JobID: f.jobID, TargetLocale: "fr-FR", SourceEntries: sources,
		// A blank translation is not finished; "hi" was not translated.
		TargetEntries: map[string]string{"greet": "Bonjour", "save2": "Enregistrer", "fresh": "  ", "10": "Dix", "tagged": "x"},
		MemoryKeys:    []string{"greet", "10", "missing"},
	}
	marks, err := CaptureFileCompletions(context.Background(), pool, in)
	if err != nil {
		t.Fatal(err)
	}
	if len(marks) == 0 {
		t.Fatal("completions marked no strings")
	}
	// A retried capture adds nothing and marks nothing.
	if marks, err = CaptureFileCompletions(context.Background(), pool, in); err != nil || len(marks) != 0 {
		t.Fatalf("retry marked %v, %v", marks, err)
	}
	var got string
	if err := pool.QueryRow(context.Background(), `select string_agg(format('%s %s %s %s', a.segment_id, x.kind, x.step, x.source), E'\n' order by a.segment_id)
		from reporting_activity x join reporting_analyses a on a.id = x.analysis_id
		where x.job_id = $1 and x.operation_key = 'completion:' || a.id || ':translation'`, f.jobID).Scan(&got); err != nil {
		t.Fatal(err)
	}
	want := "10 completion translation memory\ngreet completion translation memory\nsave2 completion translation ai\ntagged completion translation ai"
	if got != want {
		t.Fatalf("completions:\n%s\nwant:\n%s", got, want)
	}
}

func TestCaptureFileCompletionsSkipsChangedSourceText(t *testing.T) {
	pool := integrationPool(t)
	f := seed(t, pool)
	analyse(t, pool, f, firstRun)
	marks, err := CaptureFileCompletions(context.Background(), pool, FileCompletionsInput{
		OrganizationID: f.orgID, JobID: f.jobID, TargetLocale: "fr-FR",
		SourceEntries: map[string]string{"save2": "Another text"}, TargetEntries: map[string]string{"save2": "Autre"},
	})
	if err != nil || len(marks) != 0 {
		t.Fatalf("marks = %v, err = %v", marks, err)
	}
}

func TestCaptureAnalysisLeavesOutSavedStrings(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool)
	in := AnalysisInput{
		OrganizationID: f.orgID, ProjectID: f.projectID, JobID: f.jobID, SourceLocale: "en-US", TargetLocale: "fr-FR",
		Entries: []Entry{{"done", "Hello"}, {"left", "Goodbye"}, {"new", "Welcome"}},
	}
	german := in
	german.TargetLocale = "de-DE"
	for _, attempt := range []AnalysisInput{in, german} {
		if _, err := CaptureAnalysis(ctx, pool, attempt); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := CaptureFileCompletions(ctx, pool, FileCompletionsInput{
		OrganizationID: f.orgID, JobID: f.jobID, TargetLocale: "fr-FR",
		SourceEntries: map[string]string{"done": "Hello"}, TargetEntries: map[string]string{"done": "Bonjour"},
	}); err != nil {
		t.Fatal(err)
	}

	// The job runs again. It saved "done" itself, and a person translated "left" meanwhile.
	retry := in
	retry.Entries, retry.SavedKeys = []Entry{{"new", "Welcome"}}, []string{"done", "left", "never.recorded"}
	current := func(locale string) string {
		t.Helper()
		var keys string
		if err := pool.QueryRow(ctx, `select coalesce(string_agg(segment_id, ' ' order by segment_id), '') from reporting_analyses
			where job_id = $1 and target_locale = $2 and is_current`, f.jobID, locale).Scan(&keys); err != nil {
			t.Fatal(err)
		}
		return keys
	}
	for run, want := range [][]SummaryMark{
		{{f.projectID, "new"}, {f.projectID, "left"}},
		{{f.projectID, "new"}},
	} {
		marks, err := CaptureAnalysis(ctx, pool, retry)
		if err != nil || !slices.Equal(marks, want) {
			t.Fatalf("run %d marked %v, %v; want %v", run, marks, err, want)
		}
		if got := current("fr-FR"); got != "done new" {
			t.Fatalf("run %d: fr-FR has %q", run, got)
		}
	}
	if got := current("de-DE"); got != "done left new" {
		t.Fatalf("another language changed: %q", got)
	}

	// The translation was rejected and the job ran once more: the string is work again.
	if _, err := CaptureAnalysis(ctx, pool, in); err != nil {
		t.Fatal(err)
	}
	if got := current("fr-FR"); got != "done left new" {
		t.Fatalf("fr-FR has %q", got)
	}

	// Nothing left for the job is recorded as nothing.
	german.Entries, german.SavedKeys = nil, []string{"done", "left", "new"}
	if _, err := CaptureAnalysis(ctx, pool, german); err != nil {
		t.Fatal(err)
	}
	if got := current("de-DE"); got != "" {
		t.Fatalf("de-DE has %q", got)
	}
}
