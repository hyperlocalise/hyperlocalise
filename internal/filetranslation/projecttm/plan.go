package projecttm

import (
	"regexp"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
)

// PlanInput is what the untranslated strings of one language can be filled with before the model runs.
type PlanInput struct {
	Policy  nativeproject.Pretranslation
	Entries []SourceEntry
	// MemoryPrefilled is the memory's text by key, and MemoryScores each one's match score.
	MemoryPrefilled map[string]string
	MemoryScores    map[string]int
	// WaitingKeys wait for their source text to be approved: nothing fills them, and they are held.
	WaitingKeys []string
}

// Plan is how the untranslated strings of one language are filled before the model runs. Key lists
// follow the file's order.
type Plan struct {
	// Prefilled is the memory's text of each key it fills; the model translates the rest.
	Prefilled map[string]string
	// ApprovedKeys are exact and in-context memory matches saved as approved.
	ApprovedKeys []string
	// LockKeys are approved keys also locked.
	LockKeys []string
	// HeldKeys are left for people, with nothing saved: what the memory did not fill with AI fill off,
	// and the strings whose source text waits for review.
	HeldKeys []string
}

// PlanPretranslation fills untranslated strings from the memory and applies the project's
// pre-translation policy: which exact matches are confirmed and locked, and whether the model fills
// the rest (planFilePretranslation, without the HTML copy-source cells).
func PlanPretranslation(in PlanInput) Plan {
	waiting := stringSet(in.WaitingKeys)
	plan := Plan{Prefilled: make(map[string]string, len(in.MemoryPrefilled)), ApprovedKeys: []string{}, LockKeys: []string{}, HeldKeys: []string{}}
	for _, entry := range in.Entries {
		key := entry.Key
		_, waits := waiting[key]
		text, filled := in.MemoryPrefilled[key]
		if waits || !filled {
			if waits || !in.Policy.AIFill {
				plan.HeldKeys = append(plan.HeldKeys, key)
			}
			continue
		}
		plan.Prefilled[key] = text
		if in.Policy.ConfirmExactMatches && IsConfirmableMatchScore(in.MemoryScores[key]) {
			plan.ApprovedKeys = append(plan.ApprovedKeys, key)
			if in.Policy.LockExactMatches {
				plan.LockKeys = append(plan.LockKeys, key)
			}
		}
	}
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
