package projecttm

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/stretchr/testify/require"
)

func TestResolvePretranslationLocksOnlyConfirmedMatches(t *testing.T) {
	project := nativeproject.Pretranslation{MemoryThreshold: 90, ConfirmExactMatches: true, LockExactMatches: true, AIFill: true}
	require.Equal(t, project, ResolvePretranslation(project, nil, false))

	off := false
	resolved := ResolvePretranslation(project, &nativeproject.PretranslationPatch{ConfirmExactMatches: &off}, false)
	require.False(t, resolved.ConfirmExactMatches)
	require.False(t, resolved.LockExactMatches)

	on := true
	resolved = ResolvePretranslation(nativeproject.DefaultPretranslation(), &nativeproject.PretranslationPatch{LockExactMatches: &on}, false)
	require.False(t, resolved.LockExactMatches, "locking needs confirmation")

	threshold := 75
	resolved = ResolvePretranslation(project, &nativeproject.PretranslationPatch{MemoryThreshold: &threshold}, false)
	require.Equal(t, 75, resolved.MemoryThreshold)
	require.True(t, resolved.LockExactMatches)
}

func TestResolvePretranslationHasTheModelTranslateWithoutMemory(t *testing.T) {
	project := nativeproject.Pretranslation{MemoryThreshold: 90, StrictTerminology: true}
	resolved := ResolvePretranslation(project, nil, true)
	require.True(t, resolved.AIFill)
	require.True(t, resolved.StrictTerminology)

	off := false
	resolved = ResolvePretranslation(project, &nativeproject.PretranslationPatch{AIFill: &off}, true)
	require.False(t, resolved.AIFill, "the job's own override wins")
}

func TestIsSameAsSource(t *testing.T) {
	require.True(t, isSameAsSource(" Sign in now ", "Sign in now"))
	require.False(t, isSameAsSource("Hyperlocalise", "Hyperlocalise"), "single words stay on purpose")
	require.False(t, isSameAsSource("Sign in", "Connexion"))
	require.False(t, isSameAsSource("", ""))
}

func TestPickExactPrefersInContextThenMemoryOrderThenNewest(t *testing.T) {
	now := time.Now()
	contextKey := memoryinterchange.ContextKey("home.title", "")
	rows := []memoryRow{
		{id: "b", memoryID: "m2", sourceText: "Hello", targetText: "Salut m2", targetLocale: "fr", updatedAt: now},
		{id: "c", memoryID: "m1", sourceText: "Hello", targetText: "Bonjour old", targetLocale: "fr", updatedAt: now.Add(-time.Hour)},
		{id: "d", memoryID: "m1", sourceText: "Hello", targetText: "Bonjour new", targetLocale: "fr", updatedAt: now},
		{id: "e", memoryID: "m2", sourceText: "Hello", targetText: "Allô ici", targetLocale: "fr", updatedAt: now.Add(-2 * time.Hour), contextKey: contextKey},
		{id: "f", memoryID: "m1", sourceText: "Two words", targetText: "Two words", targetLocale: "fr", updatedAt: now},
		{id: "g", memoryID: "m1", sourceText: "Blank", targetText: "  ", targetLocale: "fr", updatedAt: now},
	}
	units := lookupUnits([]SourceEntry{
		{Key: "home.title", SourceText: "Hello"},
		{Key: "other", SourceText: "Hello"},
		{Key: "copy", SourceText: "Two words"},
		{Key: "blank", SourceText: "Blank"},
		{Key: "space", SourceText: "  "},
	})
	require.Len(t, units, 4, "blank sources are not looked up")
	prefilled, scores := map[string]string{}, map[string]int{}
	pickExact(units, rows, reuseInput{memoryIDs: []string{"m1", "m2"}, targetLocale: "fr", threshold: ExactMatchScore}, prefilled, scores, map[string]string{})
	require.Equal(t, map[string]string{"home.title": "Allô ici", "other": "Bonjour new"}, prefilled)
	require.Equal(t, map[string]int{"home.title": InContextMatchScore, "other": ExactMatchScore}, scores)
}

func TestPickFuzzyTakesFirstMemoryThenNewest(t *testing.T) {
	now := time.Now()
	rows := []memoryRow{
		{id: "a", memoryID: "m2", normalized: "Hello world", sourceText: "Hello world", targetText: "m2"},
		{id: "b", memoryID: "m1", normalized: "Hello world", sourceText: "Hello world", targetText: "m1 old", updatedAt: now.Add(-time.Hour)},
		{id: "c", memoryID: "m1", normalized: "Hello world", sourceText: "Hello  world", targetText: "m1 new", updatedAt: now},
		{id: "d", memoryID: "m1", normalized: "Good bye", sourceText: "Good bye", targetText: "Goodbye you"},
	}
	best := map[string]memorymatch.Match{
		"Hello world!":  {Score: 92, NormalizedText: "Hello world", HasText: true},
		"Goodbye you":   {Score: 80, NormalizedText: "Good bye", HasText: true},
		"Low score":     {Score: 60, NormalizedText: "Hello world", HasText: true},
		"No normalized": {Score: 95},
	}
	remaining := lookupUnits([]SourceEntry{
		{Key: "a", SourceText: "Hello world!"},
		{Key: "b", SourceText: "Goodbye you"},
		{Key: "c", SourceText: "Low score"},
		{Key: "d", SourceText: "No normalized"},
	})
	prefilled, scores := map[string]string{}, map[string]int{}
	pickFuzzy(remaining, rows, best, reuseInput{memoryIDs: []string{"m1", "m2"}, threshold: 75}, prefilled, scores, map[string]string{})
	require.Equal(t, map[string]string{"a": "m1 new"}, prefilled, "a match copying the string's own source is skipped")
	require.Equal(t, map[string]int{"a": 92}, scores)
}

func TestPickFuzzySwapsNumbersIn(t *testing.T) {
	rows := []memoryRow{
		{id: "a", memoryID: "m1", sourceText: "Order 1027 has shipped", normalized: "Order 1027 has shipped", targetText: "La commande 1027 est partie"},
	}
	best := map[string]memorymatch.Match{
		"Order 5512 has shipped": {Score: 81, NormalizedText: "Order 1027 has shipped", HasText: true},
		"Order 5512 was shipped": {Score: 77, NormalizedText: "Order 1027 has shipped", HasText: true},
	}
	remaining := lookupUnits([]SourceEntry{
		{Key: "number", SourceText: "Order 5512 has shipped"},
		{Key: "words", SourceText: "Order 5512 was shipped"},
	})
	prefilled, scores := map[string]string{}, map[string]int{}
	pickFuzzy(remaining, rows, best, reuseInput{memoryIDs: []string{"m1"}, threshold: 75}, prefilled, scores, map[string]string{})
	require.Equal(t, map[string]string{"number": "La commande 5512 est partie", "words": "La commande 1027 est partie"}, prefilled)
	require.Equal(t, map[string]int{"number": 81, "words": 77}, scores, "the score stays, so a person still checks it")
}

func TestPickExactTakesTheMatchPenaltyOff(t *testing.T) {
	contextKey := memoryinterchange.ContextKey("home.title", "")
	rows := []memoryRow{
		{id: "a", memoryID: "old", sourceText: "Hello", targetText: "old in context", targetLocale: "fr", contextKey: contextKey},
		{id: "b", memoryID: "new", sourceText: "Hello", targetText: "new", targetLocale: "fr"},
		{id: "c", memoryID: "old", sourceText: "Only old", targetText: "vieux", targetLocale: "fr"},
	}
	units := lookupUnits([]SourceEntry{{Key: "home.title", SourceText: "Hello"}, {Key: "only", SourceText: "Only old"}})
	in := reuseInput{memoryIDs: []string{"old", "new"}, penalties: map[string]int{"old": 1}, targetLocale: "fr", threshold: ExactMatchScore}

	prefilled, scores := map[string]string{}, map[string]int{}
	pickExact(units, rows, in, prefilled, scores, map[string]string{})
	require.Equal(t, map[string]string{"home.title": "new"}, prefilled, "a penalty of 1 already stops a match from being exact")
	require.Equal(t, map[string]int{"home.title": ExactMatchScore}, scores)

	in.threshold = 99
	prefilled, scores = map[string]string{}, map[string]int{}
	pickExact(units, rows, in, prefilled, scores, map[string]string{})
	require.Equal(t, map[string]string{"home.title": "new", "only": "vieux"}, prefilled)
	require.Equal(t, map[string]int{"home.title": ExactMatchScore, "only": 99}, scores)
}

func TestPlanPretranslation(t *testing.T) {
	in := PlanInput{
		Policy:          nativeproject.Pretranslation{MemoryThreshold: 80, ConfirmExactMatches: true, LockExactMatches: true, AIFill: true},
		Entries:         []SourceEntry{{"a", "A"}, {"b", "B"}, {"c", "C"}, {"d", "D"}, {"e", "E"}},
		MemoryPrefilled: map[string]string{"a": "mem a", "b": "mem b", "c": "mem c", "d": "mem d"},
		MemoryScores:    map[string]int{"a": 101, "b": 85, "c": 100, "d": 100},
		WaitingKeys:     []string{"d"},
	}
	filled := map[string]string{"a": "mem a", "b": "mem b", "c": "mem c"}
	plan := PlanPretranslation(in)
	require.Equal(t, filled, plan.Prefilled)
	require.Equal(t, []string{"a", "c"}, plan.ApprovedKeys, "fuzzy matches are never confirmed")
	require.Equal(t, []string{"a", "c"}, plan.LockKeys)
	require.Equal(t, []string{"d"}, plan.HeldKeys, "nothing fills a string whose source text waits")

	in.Policy = nativeproject.Pretranslation{MemoryThreshold: 100, ConfirmExactMatches: true}
	plan = PlanPretranslation(in)
	require.Equal(t, filled, plan.Prefilled)
	require.Equal(t, []string{"a", "c"}, plan.ApprovedKeys)
	require.Empty(t, plan.LockKeys)
	require.Equal(t, []string{"d", "e"}, plan.HeldKeys)
}

func TestLocaleResult(t *testing.T) {
	entries := []SourceEntry{{"mem", "M"}, {"held", "H"}, {"new", "N"}}
	plan := Plan{
		Prefilled: map[string]string{"mem": "m"}, ApprovedKeys: []string{"mem"}, LockKeys: []string{"mem"}, HeldKeys: []string{"held"},
	}
	score := 100
	result := localeResult(entries, plan, MemoryResult{Scores: map[string]int{"mem": score}, EntryIDs: map[string]string{"mem": "entry"}})
	require.Equal(t, []Prefill{
		{Key: "mem", SourceText: "M", Text: "m", Origin: OriginMemory, TMScore: &score, MemoryEntryID: "entry", Approved: true, Locked: true},
		{Key: "held", SourceText: "H", Held: true},
		{Key: "new", SourceText: "N"},
	}, result.Strings)
	require.False(t, result.Strings[1].Pending())
	require.True(t, result.Strings[2].Pending())
	require.Equal(t, 1, result.MemoryKeyCount)
}

func TestKeepCustomPlaceholders(t *testing.T) {
	sources := map[string]string{"a": "Hi %name%", "b": "Hi %name%", "c": "Plain", "d": "Run \x1eHLMDPH_ABC_0\x1f %x%"}
	prefills := map[string]string{"a": "Salut %name%", "b": "Salut", "c": "Simple %extra%", "d": "Lancer %x%"}
	kept, dropped := KeepCustomPlaceholders(sources, prefills, []string{`%[a-z]+%`})
	require.Equal(t, map[string]string{"a": "Salut %name%", "d": "Lancer %x%"}, kept)
	require.ElementsMatch(t, []string{"b", "c"}, dropped)

	kept, dropped = KeepCustomPlaceholders(sources, prefills, nil)
	require.Equal(t, prefills, kept)
	require.Empty(t, dropped)
}

func TestAgentTranslationChanges(t *testing.T) {
	jobID := "job_1"
	before := map[string]translationSnapshot{
		"t1": {id: "t1", keyID: "k1", text: "old", status: "needs_review"},
		"t2": {id: "t2", keyID: "k2", text: "kept", status: "approved"},
		"t3": {id: "t3", keyID: "k3", text: "same", status: "needs_review"},
	}
	saved := []translationSnapshot{
		{id: "t1", keyID: "k1", text: "new", status: "needs_review", sourceJobID: &jobID},
		{id: "t2", keyID: "k2", text: "kept", status: "approved"},
		{id: "t3", keyID: "k3", text: "same", status: "needs_review"},
		{id: "t4", keyID: "k4", text: "added", status: "approved"},
	}
	require.Equal(t, []segmentChange{{"updated", "k1"}, {"added", "k4"}}, agentTranslationChanges(before, saved))
}

func TestAgentTranslationEvents(t *testing.T) {
	events, err := agentTranslationEvents(agentActivityInput{
		organizationID: "6f1d6f53-8c4e-4c1e-9d55-2f0a8c1f6c11",
		projectID:      "proj_1",
		jobID:          "job_1",
		sourcePath:     `./locales\\en//app.json`,
		targetLocale:   "fr-FR",
		nextStatus:     "approved",
		segments:       []segmentChange{{"added", "k1"}},
	}, time.Now())
	require.NoError(t, err)
	require.Len(t, events, 1)
	require.Equal(t, "agent", events[0].ActorKind)
	require.Equal(t, "string_segment", events[0].TargetKind)
	require.Equal(t, "k1", events[0].TargetID)
	var payload map[string]any
	require.NoError(t, json.Unmarshal(events[0].Payload, &payload))
	require.Equal(t, map[string]any{
		"fileName": "app.json", "name": "app.json", "projectId": "proj_1", "segmentId": "k1",
		"sourcePath": "locales/en/app.json", "targetLocale": "fr-FR", "change": "added", "jobId": "job_1",
		"nextStatus": "approved",
	}, payload)
}

func TestChunk(t *testing.T) {
	require.Equal(t, [][]int{{1, 2}, {3}}, chunk([]int{1, 2, 3}, 2))
	require.Empty(t, chunk([]int{}, 2))
}

func TestChangedSinceJobStarted(t *testing.T) {
	startedAt := time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)
	after, before := startedAt.Add(time.Hour), startedAt.Add(-time.Hour)
	job, other := "job-1", "job-2"
	row := func(updatedAt time.Time, provenance string, sourceJobID *string) translationSnapshot {
		return translationSnapshot{updatedAt: updatedAt, provenance: provenance, sourceJobID: sourceJobID, status: "needs_review"}
	}
	rejected := row(after, "translation_job", &job)
	rejected.status = "rejected"

	require.True(t, changedSinceJobStarted(row(after, "manual", nil), job, startedAt), "a person's later save")
	require.True(t, changedSinceJobStarted(row(after, "manual", &job), job, startedAt), "a person's edit on the job's text")
	require.True(t, changedSinceJobStarted(row(after, "translation_job", &other), job, startedAt), "another job's later text")
	require.False(t, changedSinceJobStarted(row(after, "translation_job", &job), job, startedAt), "the job's own text")
	require.True(t, changedSinceJobStarted(rejected, job, startedAt), "a person's review of the job's text")
	require.False(t, changedSinceJobStarted(row(before, "manual", nil), job, startedAt), "text from before the job")
	require.False(t, changedSinceJobStarted(row(after, "manual", nil), job, time.Time{}), "no job row")
}
