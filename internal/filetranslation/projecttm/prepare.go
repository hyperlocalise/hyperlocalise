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
	// PlaceholderPatterns are the file's custom placeholder patterns: memory text that breaks
	// them goes to the model.
	PlaceholderPatterns []string
	// Entries are the file's strings in file order.
	Entries []SourceEntry
	// MatchBudget bounds fuzzy matching; 0 means DefaultMatchBudget.
	MatchBudget  time.Duration
	MatchOptions memorymatch.ScopeOptions
}

// Prefill is one string's starting state.
type Prefill struct {
	Key string
	// Held strings are left for people (AI fill off): Text is the source and Origin "source".
	Held bool
	// Text is the reused text; empty with Origin empty when nothing fills the string, and the
	// model translates it.
	Text string
	// Origin is OriginMemory, OriginProject, OriginCopy or OriginSource, or empty when pending.
	Origin string
	// InProject means Text is the translation the project already has, whether or not the memory
	// holds the same text: the job has nothing to translate or save.
	InProject bool
	// TMScore is the key's memory match score when the memory filled it (even when the project's
	// text won); nil otherwise.
	TMScore *int
	// MemoryEntryID is the memory entry Text comes from, with Origin OriginMemory.
	MemoryEntryID string
	// Approved and Locked are the policy's decision for a confirmed exact memory match. The
	// caller clears both when the reused text is saved for review after its check.
	Approved bool
	Locked   bool
	// ProjectApproved means the project holds an approved translation of the key, and
	// ApprovedText is that translation: the answer check keeps an approved translation unchanged.
	ProjectApproved bool
	ApprovedText    *string
}

// Pending reports whether the model translates the string.
func (p Prefill) Pending() bool {
	return !p.Held && p.Origin == ""
}

// LocaleResult is one language's starting state.
type LocaleResult struct {
	// Strings is every string's starting state, in file order.
	Strings []Prefill
	// MemoryKeyCount and ProjectKeyCount are how many strings the memory and the project filled.
	MemoryKeyCount  int
	ProjectKeyCount int
	// AnalysisScores is each key's best match score in the project's memory, and
	// MatchingUnavailable says matching ran out of time; both are for Reports' match analysis.
	AnalysisScores      map[string]int
	MatchingUnavailable bool
}

// PrepareLocale fills one language of a file job from the project's memory and saved translations
// and applies the pre-translation policy (preparePipelineLocaleStep up to the answer check). The
// caller checks each filled string like a model answer (glossary and placeholders), sends the
// failures to the model, and writes the segments.
func PrepareLocale(ctx context.Context, db DB, in PrepareInput) (LocaleResult, error) {
	memory, err := MatchMemory(ctx, db, MemoryInput{
		ProjectID:    in.ProjectID,
		SourceLocale: in.SourceLocale,
		TargetLocale: in.TargetLocale,
		Entries:      in.Entries,
		Reuse:        !in.IgnoreTranslationMemory,
		Threshold:    in.Policy.MemoryThreshold,
		MatchBudget:  in.MatchBudget,
		MatchOptions: in.MatchOptions,
	})
	if err != nil {
		return LocaleResult{}, err
	}
	memoryPrefilled := map[string]string{}
	memoryScores := map[string]int{}
	if !in.IgnoreTranslationMemory {
		sources := make(map[string]string, len(in.Entries))
		for _, entry := range in.Entries {
			sources[entry.Key] = entry.SourceText
		}
		memoryPrefilled, _ = KeepCustomPlaceholders(sources, memory.Prefilled, in.PlaceholderPatterns)
		memoryScores = memory.Scores
	}

	project := ProjectPrefill{Prefilled: map[string]string{}}
	if in.RepositorySourcePath != "" {
		project, err = LoadProjectPrefill(ctx, db, ProjectPrefillInput{
			OrganizationID: in.OrganizationID,
			ProjectID:      in.ProjectID,
			SourcePath:     in.RepositorySourcePath,
			TargetLocale:   in.TargetLocale,
			JobID:          in.JobID,
		})
		if err != nil {
			return LocaleResult{}, err
		}
	}

	plan := PlanPretranslation(PlanInput{
		Policy:           in.Policy,
		Entries:          in.Entries,
		MemoryPrefilled:  memoryPrefilled,
		MemoryScores:     memoryScores,
		ProjectPrefilled: project.Prefilled,
		RetryKeys:        project.RetryKeys,
		WaitingKeys:      project.WaitingKeys,
	})
	return localeResult(in.Entries, plan, project, memoryScores, memory), nil
}

func localeResult(entries []SourceEntry, plan Plan, project ProjectPrefill, memoryScores map[string]int, memory MemoryResult) LocaleResult {
	held := stringSet(plan.HeldKeys)
	memoryKeys := stringSet(plan.MemoryKeys)
	projectKeys := stringSet(plan.ProjectKeys)
	approvedKeys := stringSet(plan.ApprovedKeys)
	lockKeys := stringSet(plan.LockKeys)
	projectApproved := stringSet(project.ApprovedKeys)
	result := LocaleResult{
		Strings:             make([]Prefill, 0, len(entries)),
		MemoryKeyCount:      len(plan.MemoryKeys),
		ProjectKeyCount:     len(plan.ProjectKeys),
		AnalysisScores:      memory.AnalysisScores,
		MatchingUnavailable: memory.MatchingUnavailable,
	}
	for _, entry := range entries {
		key := entry.Key
		if _, ok := held[key]; ok {
			result.Strings = append(result.Strings, Prefill{Key: key, Held: true, Text: entry.SourceText, Origin: OriginSource})
			continue
		}
		text, ok := plan.Prefilled[key]
		if !ok {
			result.Strings = append(result.Strings, Prefill{Key: key})
			continue
		}
		prefill := Prefill{Key: key, Text: text, Origin: OriginCopy}
		_, prefill.InProject = projectKeys[key]
		if _, ok := memoryKeys[key]; ok {
			prefill.Origin = OriginMemory
			prefill.MemoryEntryID = memory.EntryIDs[key]
		} else if prefill.InProject {
			prefill.Origin = OriginProject
		}
		if score, ok := memoryScores[key]; ok {
			prefill.TMScore = &score
		}
		_, prefill.Approved = approvedKeys[key]
		_, prefill.Locked = lockKeys[key]
		if _, ok := projectApproved[key]; ok {
			prefill.ProjectApproved = true
			approvedText := project.Prefilled[key]
			prefill.ApprovedText = &approvedText
		}
		result.Strings = append(result.Strings, prefill)
	}
	return result
}
