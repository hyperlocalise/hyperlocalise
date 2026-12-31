package main

import (
	"context"
	"slices"
	"strings"
	"unicode/utf16"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/wordbreak"
)

// editorCatMemoryFragment is a memory entry whose whole source is a part of a string.
type editorCatMemoryFragment struct {
	ID           string `json:"id"`
	SourceText   string `json:"sourceText"`
	TargetText   string `json:"targetText"`
	ContextLabel string `json:"contextLabel,omitempty"`
	NeedsReview  bool   `json:"needsReview,omitempty"`
}

// The limits are those of the web editor (lib/translation/memory-fragments.ts).
const (
	// A single word is a glossary's work, and would fill the list with everyday words.
	memoryFragmentMinWords = 2
	// A longer part is not looked up, and neither are the words of a string after the first 150.
	memoryFragmentMaxPartWords   = 30
	memoryFragmentMaxStringWords = 150
	memoryFragmentLimit          = 5
	// editorCatExactMatchPercent is the score from which a match covers the whole string.
	editorCatExactMatchPercent = 100
)

// memoryStringPart is a run of whole words in a string. start is its first word and end the one
// after its last, as positions in the string's words.
type memoryStringPart struct {
	text       string
	start, end int
}

// capitalizationTwin is text with the case of its first letter switched.
func capitalizationTwin(text string) string {
	_, size := utf8.DecodeRuneInString(text)
	first := text[:size]
	if lower := strings.ToLower(first); lower != first {
		return lower + text[size:]
	}
	return strings.ToUpper(first) + text[size:]
}

// memoryStringParts lists the runs of whole words in a string, each also with the punctuation
// right after it, because an entry can end with a full stop where the string goes on. The whole
// string is left out.
func memoryStringParts(sourceText string) []memoryStringPart {
	text := normalizeMemorySourceText(sourceText)
	units := utf16.Encode([]rune(text))
	slice := func(start, end int) string { return string(utf16.Decode(units[start:end])) }

	type word struct{ start, end, punctuationEnd int }
	var words []word
	for _, segment := range wordbreak.Segments(text) {
		if segment.WordLike {
			if len(words) == memoryFragmentMaxStringWords {
				break
			}
			words = append(words, word{segment.Start, segment.End, segment.End})
			continue
		}
		if len(words) == 0 {
			continue
		}
		last := &words[len(words)-1]
		if last.punctuationEnd == segment.Start && strings.TrimSpace(slice(segment.Start, segment.End)) != "" {
			last.punctuationEnd = segment.End
		}
	}

	var parts []memoryStringPart
	for start, first := range words {
		longest := min(len(words), start+memoryFragmentMaxPartWords)
		for end := start + memoryFragmentMinWords; end <= longest; end++ {
			last := words[end-1]
			for _, stop := range slices.Compact([]int{last.end, last.punctuationEnd}) {
				if first.start == 0 && stop == len(units) {
					continue
				}
				parts = append(parts, memoryStringPart{text: slice(first.start, stop), start: start, end: end})
			}
		}
	}
	return parts
}

// findEditorCatMemoryFragments returns the memory entries that translate a part of a string, in
// the order of the string. The longest parts win, and no two overlap. A part may differ from the
// entry in the case of its first letter.
func findEditorCatMemoryFragments(ctx context.Context, db dictionaryPool, organizationID, projectID, sourceLocale, targetLocale, sourceText string) ([]editorCatMemoryFragment, error) {
	fragments := []editorCatMemoryFragment{}
	parts := memoryStringParts(sourceText)
	if len(parts) == 0 {
		return fragments, nil
	}
	texts := make([]string, 0, 2*len(parts))
	for _, part := range parts {
		texts = append(texts, part.text, capitalizationTwin(part.text))
	}
	slices.Sort(texts)
	texts = slices.Compact(texts)

	// Of several translations of a part: an approved one first, then the newest.
	rows, err := db.Query(ctx, `
        select distinct on (e.normalized_source_text)
               e.normalized_source_text, e.id::text, e.source_text, e.target_text, m.name,
               e.review_status <> 'approved'
        from project_memories pm
        join memories m on m.id = pm.memory_id
        join memory_entries e on e.memory_id = m.id
        where pm.project_id = $2 and m.organization_id = $1 and m.status = 'active'
          and m.capability_mode is distinct from 'reference_only'
          and e.source_locale = $3 and e.target_locale = $4 and e.target_text <> ''
          and `+editorCatMatchableReviewStatusSQL+`
          and e.normalized_source_text = any($5::text[])
        order by e.normalized_source_text, (e.review_status = 'approved') desc, e.updated_at desc, e.id`,
		organizationID, projectID, sourceLocale, targetLocale, texts)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byText := map[string]editorCatMemoryFragment{}
	for rows.Next() {
		var text string
		var fragment editorCatMemoryFragment
		if err := rows.Scan(&text, &fragment.ID, &fragment.SourceText, &fragment.TargetText,
			&fragment.ContextLabel, &fragment.NeedsReview); err != nil {
			return nil, err
		}
		byText[text] = fragment
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	slices.SortStableFunc(parts, func(left, right memoryStringPart) int {
		if words := (right.end - right.start) - (left.end - left.start); words != 0 {
			return words
		}
		if length := utf8.RuneCountInString(right.text) - utf8.RuneCountInString(left.text); length != 0 {
			return length
		}
		return left.start - right.start
	})
	type takenPart struct {
		memoryStringPart
		fragment editorCatMemoryFragment
	}
	var taken []takenPart
	for _, part := range parts {
		fragment, ok := byText[part.text]
		if !ok {
			fragment, ok = byText[capitalizationTwin(part.text)]
		}
		if !ok || slices.ContainsFunc(taken, func(other takenPart) bool {
			return part.start < other.end && other.start < part.end
		}) {
			continue
		}
		taken = append(taken, takenPart{part, fragment})
		if len(taken) == memoryFragmentLimit {
			break
		}
	}
	slices.SortFunc(taken, func(left, right takenPart) int { return left.start - right.start })
	for _, part := range taken {
		fragments = append(fragments, part.fragment)
	}
	return fragments, nil
}
