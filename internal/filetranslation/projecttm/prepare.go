package projecttm

import (
	"context"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
)

// PrepareInput is one language of a file job to fill before the model runs.
type PrepareInput struct {
	OrganizationID string
	ProjectID      string
	JobID          string
	SourceLocale   string
	TargetLocale   string
	// RepositorySourcePath is the project file the job translates; empty for a file outside the
	// project, which takes nothing from the project's saved translations.
	RepositorySourcePath string
	// IgnoreTranslationMemory turns memory reuse off; the memory is still matched for Reports.
	IgnoreTranslationMemory bool
	// Policy is the resolved pre-translation policy (ResolvePretranslation).
	Policy nativeproject.Pretranslation
	// PlaceholderPatterns are the file's custom placeholder patterns: memory text and unapproved
	// translations that break them go to the model.
	PlaceholderPatterns []string
	// Entries are the file's strings in file order.
	Entries []SourceEntry
	// MatchBudget bounds fuzzy matching; 0 means DefaultMatchBudget.
	MatchBudget  time.Duration
	MatchOptions memorymatch.ScopeOptions
}

// Prefill is the starting state of one string that needs work.
type Prefill struct {
	Key        string
	SourceText string
	// Held strings are left for people: AI fill is off, or their source text waits for review.
	Held bool
	// Text is the memory's text, with Origin OriginMemory. Both are empty when the memory has none,
	// and the model translates the string.
	Text   string
	Origin string
	// TMScore is the memory match's score; nil without one.
	TMScore *int
	// MemoryEntryID is the memory entry Text comes from.
	MemoryEntryID string
	// Approved and Locked are the policy's decision for a confirmed exact memory match. The
	// caller clears both when the reused text is saved for review after its check.
	Approved bool
	Locked   bool
}

// Pending reports whether the model translates the string.
func (p Prefill) Pending() bool {
	return !p.Held && p.Origin == ""
}

// LocaleResult is one language's starting state.
type LocaleResult struct {
	// Strings are the strings that need work, in file order.
	Strings []Prefill
	// KeptKeys are the strings the job leaves as they are, because the project already has a
	// translation of them or hides them.
	KeptKeys []string
	// MemoryKeyCount is how many strings the memory filled.
	MemoryKeyCount int
	// AnalysisScores is the best match score in the project's memory of each key in Strings, and
	// MatchingUnavailable says matching ran out of time; both are for Reports' match analysis.
	AnalysisScores      map[string]int
	MatchingUnavailable bool
}

// PrepareLocale finds the strings one language of a file job still needs, fills them from the
// project's memory and applies the pre-translation policy. A string that is already translated is
// neither read nor matched. The caller checks each filled string like a model answer (glossary and
// placeholders), sends the failures to the model, and writes the segments. The job's strings must be
// in file_translation_strings.
func PrepareLocale(ctx context.Context, db DB, in PrepareInput) (LocaleResult, error) {
	todo := Untranslated{Entries: in.Entries}
	if in.RepositorySourcePath != "" {
		var err error
		todo, err = LoadUntranslated(ctx, db, UntranslatedInput{
			OrganizationID:      in.OrganizationID,
			ProjectID:           in.ProjectID,
			JobID:               in.JobID,
			SourcePath:          in.RepositorySourcePath,
			TargetLocale:        in.TargetLocale,
			PlaceholderPatterns: in.PlaceholderPatterns,
			Entries:             in.Entries,
		})
		if err != nil {
			return LocaleResult{}, err
		}
	}
	if len(todo.Entries) == 0 {
		return LocaleResult{KeptKeys: todo.KeptKeys}, nil
	}
	memory, err := MatchMemory(ctx, db, MemoryInput{
		ProjectID:    in.ProjectID,
		SourceLocale: in.SourceLocale,
		TargetLocale: in.TargetLocale,
		Entries:      todo.Entries,
		Reuse:        !in.IgnoreTranslationMemory,
		Threshold:    in.Policy.MemoryThreshold,
		MatchBudget:  in.MatchBudget,
		MatchOptions: in.MatchOptions,
	})
	if err != nil {
		return LocaleResult{}, err
	}
	sources := make(map[string]string, len(todo.Entries))
	for _, entry := range todo.Entries {
		sources[entry.Key] = entry.SourceText
	}
	memory.Prefilled, _ = KeepCustomPlaceholders(sources, memory.Prefilled, in.PlaceholderPatterns)
	plan := PlanPretranslation(PlanInput{
		Policy:          in.Policy,
		Entries:         todo.Entries,
		MemoryPrefilled: memory.Prefilled,
		MemoryScores:    memory.Scores,
		WaitingKeys:     todo.WaitingKeys,
	})
	result := localeResult(todo.Entries, plan, memory)
	result.KeptKeys = todo.KeptKeys
	return result, nil
}

func localeResult(entries []SourceEntry, plan Plan, memory MemoryResult) LocaleResult {
	held := stringSet(plan.HeldKeys)
	approvedKeys := stringSet(plan.ApprovedKeys)
	lockKeys := stringSet(plan.LockKeys)
	result := LocaleResult{
		Strings:             make([]Prefill, 0, len(entries)),
		MemoryKeyCount:      len(plan.Prefilled),
		AnalysisScores:      memory.AnalysisScores,
		MatchingUnavailable: memory.MatchingUnavailable,
	}
	for _, entry := range entries {
		key := entry.Key
		prefill := Prefill{Key: key, SourceText: entry.SourceText}
		if _, ok := held[key]; ok {
			prefill.Held = true
		} else if text, ok := plan.Prefilled[key]; ok {
			prefill.Text = text
			prefill.Origin = OriginMemory
			prefill.MemoryEntryID = memory.EntryIDs[key]
			if score, ok := memory.Scores[key]; ok {
				prefill.TMScore = &score
			}
			_, prefill.Approved = approvedKeys[key]
			_, prefill.Locked = lockKeys[key]
		}
		result.Strings = append(result.Strings, prefill)
	}
	return result
}
