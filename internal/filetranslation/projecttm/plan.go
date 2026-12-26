package projecttm

import (
	"maps"
	"regexp"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
)

// PlanInput is what one language of a file job can be filled with before the model runs.
type PlanInput struct {
	Policy  nativeproject.Pretranslation
	Entries []SourceEntry
	// MemoryPrefilled is the memory's text by key, and MemoryScores each one's match score.
	MemoryPrefilled map[string]string
	MemoryScores    map[string]int
	// ProjectPrefilled is the project's saved translation by key; RetryKeys drop theirs.
	ProjectPrefilled map[string]string
	RetryKeys        []string
	// WaitingKeys wait for their source text to be approved: nothing fills them, and they are held.
	WaitingKeys []string
}

// Plan is how one language is filled before the model runs. Key lists follow the file's order.
type Plan struct {
	// Prefilled is the starting text of each key filled; the model translates the rest.
	Prefilled map[string]string
	// MemoryKeys hold the memory's text, which Reports counts as memory work.
	MemoryKeys []string
	// ProjectKeys hold the project's saved translation, which Reports counted when it was saved.
	ProjectKeys []string
	// ApprovedKeys are exact and in-context memory matches saved as approved.
	ApprovedKeys []string
	// LockKeys are approved keys also locked.
	LockKeys []string
	// HeldKeys are left for people, prefilled with their source, nothing saved: what nothing filled
	// with AI fill off, and the strings whose source text waits for review.
	HeldKeys []string
}

// PlanPretranslation fills one language from the memory, then the project's saved translations (a
// retried same-as-source draft gives way to the memory), and applies the project's pre-translation
// policy: which exact matches are confirmed and locked, and whether the model fills the rest
// (planFilePretranslation, without the HTML copy-source cells).
func PlanPretranslation(in PlanInput) Plan {
	retry := stringSet(in.RetryKeys)
	waiting := stringSet(in.WaitingKeys)
	prefilled := make(map[string]string, len(in.MemoryPrefilled)+len(in.ProjectPrefilled))
	for key, text := range in.MemoryPrefilled {
		if _, waits := waiting[key]; !waits {
			prefilled[key] = text
		}
	}
	for key, text := range in.ProjectPrefilled {
		if _, skip := retry[key]; !skip {
			prefilled[key] = text
		}
	}
	plan := Plan{Prefilled: prefilled, MemoryKeys: []string{}, ProjectKeys: []string{}, ApprovedKeys: []string{}, LockKeys: []string{}, HeldKeys: []string{}}
	for _, entry := range in.Entries {
		key := entry.Key
		text, filled := prefilled[key]
		if memoryText, ok := in.MemoryPrefilled[key]; ok && filled && text == memoryText {
			plan.MemoryKeys = append(plan.MemoryKeys, key)
			if in.Policy.ConfirmExactMatches && IsConfirmableMatchScore(in.MemoryScores[key]) {
				plan.ApprovedKeys = append(plan.ApprovedKeys, key)
				if in.Policy.LockExactMatches {
					plan.LockKeys = append(plan.LockKeys, key)
				}
			}
		}
		if projectText, ok := in.ProjectPrefilled[key]; ok {
			if _, skip := retry[key]; !skip && filled && text == projectText {
				plan.ProjectKeys = append(plan.ProjectKeys, key)
			}
		}
	}
	held := map[string]string{}
	for _, entry := range in.Entries {
		_, waits := waiting[entry.Key]
		if _, ok := prefilled[entry.Key]; !ok && (waits || !in.Policy.AIFill) {
			plan.HeldKeys = append(plan.HeldKeys, entry.Key)
			held[entry.Key] = entry.SourceText
		}
	}
	maps.Copy(prefilled, held)
	return plan
}

// internalMarkupPattern matches the ingest sentinels for markup the file writer restores. They are
// removed before custom placeholders are matched, as QA does, so a broad pattern cannot match
// inside one.
var internalMarkupPattern = regexp.MustCompile("\x1eHL(?:MD|HT|LQ|UE|OX|JN)PH_[A-Za-z0-9]+_[0-9]+\x1f")

// KeepCustomPlaceholders drops the prefills that do not keep their source's custom placeholders,
// so broken reuse goes back to the model instead of into the file
// (partitionPrefillsByCustomPlaceholders). It returns the kept prefills and the dropped keys.
func KeepCustomPlaceholders(sources map[string]string, prefills map[string]string, patterns []string) (map[string]string, []string) {
	kept := make(map[string]string, len(prefills))
	compiled := segmentvalidate.CompileCustomPlaceholderPatterns(patterns)
	dropped := []string{}
	for key, text := range prefills {
		source, ok := sources[key]
		if len(compiled) > 0 && ok && placeholdersDiffer(compiled, source, text) {
			dropped = append(dropped, key)
			continue
		}
		kept[key] = text
	}
	return kept, dropped
}

func placeholdersDiffer(patterns []*regexp.Regexp, source, target string) bool {
	expected := segmentvalidate.ExtractCustomPlaceholders(patterns, internalMarkupPattern.ReplaceAllString(source, ""))
	actual := segmentvalidate.ExtractCustomPlaceholders(patterns, internalMarkupPattern.ReplaceAllString(target, ""))
	if len(expected) != len(actual) {
		return true
	}
	for i := range expected {
		if expected[i] != actual[i] {
			return true
		}
	}
	return false
}
