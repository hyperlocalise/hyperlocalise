// Package acceptedwords works out which words a project accepts in a locale, from the words of the
// dictionaries it uses. go-svc serves them over REST and Harmonia syncs them.
//
// Keep it in step with apps/hyperlocalise-web/src/lib/spellcheck-dictionary/accepted-words.ts.
package acceptedwords

import (
	"context"
	"encoding/json"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/text/collate"
	"golang.org/x/text/language"
)

const (
	// MaxWords and MaxBytes cap the words of one locale.
	MaxWords = 5000
	MaxBytes = 256 * 1024
)

// DB reads rows.
type DB interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

// Word is one entry of a dictionary that a project uses.
type Word struct {
	Locale, Word string
	// Folded is the word without its casing.
	Folded       string
	DictionaryID string
	MatchCase    bool
	// Priority and CreatedAt are the dictionary's place among the project's dictionaries.
	Priority  int
	CreatedAt time.Time
}

// Resolved is every accepted word of a project locale.
type Resolved struct {
	Words []string
	// CaseSensitive are the entries of Words accepted only as written. They
	// stay in Words so a client that reads only Words keeps accepting them.
	CaseSensitive []string
}

// ForProject resolves the words a project accepts in a locale. A locale that is not one has none.
func ForProject(ctx context.Context, db DB, organizationID, projectID, locale string) (Resolved, error) {
	tag, err := language.Parse(strings.ReplaceAll(locale, "_", "-"))
	if err != nil {
		return Resolved{}, nil //nolint:nilerr // a locale that is not one has no accepted words
	}
	rows, err := Load(ctx, db, organizationID, projectID, tag.String())
	if err != nil {
		return Resolved{}, err
	}
	return Merge(rows), nil
}

// Load reads the words of the project's active
// dictionaries that apply to locale, including those shared by its base locale.
func Load(ctx context.Context, db DB, organizationID, projectID, locale string) ([]Word, error) {
	rows, err := db.Query(ctx, loadSQL, projectID, organizationID, locale)
	if err != nil {
		return nil, err
	}
	return collect(rows, locale)
}

// Queue adds Load's read to a batch. read gets the words when the batch's results are read.
func Queue(batch *pgx.Batch, organizationID, projectID, locale string, read func([]Word)) {
	batch.Queue(loadSQL, projectID, organizationID, locale).Query(func(rows pgx.Rows) error {
		words, err := collect(rows, locale)
		if err == nil {
			read(words)
		}
		return err
	})
}

const loadSQL = `select w.locale,w.word,w.word_normalized,w.match_case,a.priority,a.created_at,a.library_id from project_spellcheck_word_libraries a join spellcheck_word_libraries d on d.id=a.library_id join spellcheck_word_library_words w on w.library_id=d.id and w.locale=any(array_append(d.shared_locales,$3::text)) where a.project_id=$1 and a.organization_id=$2 and d.organization_id=$2 and d.status='active' and split_part(w.locale,'-',1)=split_part($3,'-',1) order by a.priority,a.created_at,a.library_id`

func collect(rows pgx.Rows, locale string) ([]Word, error) {
	defer rows.Close()
	wordRows := []Word{}
	for rows.Next() {
		var row Word
		if err := rows.Scan(&row.Locale, &row.Word, &row.Folded, &row.MatchCase, &row.Priority, &row.CreatedAt, &row.DictionaryID); err != nil {
			return nil, err
		}
		wordRows = append(wordRows, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return ForLocale(wordRows, locale), nil
}

// LocaleGroup identifies the written language of a locale: its
// language and script. Locales of one group are regional variants of each
// other, such as en-US and en-GB. zh-CN and zh-TW are not, because they use
// different scripts. Keep it in step with spellcheckLocaleGroup in the web app.
func LocaleGroup(locale string) (string, bool) {
	tag, err := language.Parse(locale)
	if err != nil {
		return "", false
	}
	base, _ := tag.Base()
	script, _ := tag.Script()
	return base.String() + "-" + script.String(), true
}

// ForLocale keeps the words that apply to locale: its own, and
// those a dictionary shares from another locale of the same group. A
// dictionary's own entry for the locale replaces the shared one, so a variant
// can set its own casing and Match case.
func ForLocale(rows []Word, locale string) []Word {
	type entry struct{ dictionaryID, folded string }
	own := map[entry]struct{}{}
	for _, row := range rows {
		if row.Locale == locale {
			own[entry{row.DictionaryID, row.Folded}] = struct{}{}
		}
	}
	group, known := LocaleGroup(locale)
	inherits := map[string]bool{}
	result := make([]Word, 0, len(rows))
	for _, row := range rows {
		if row.Locale != locale {
			applies, checked := inherits[row.Locale]
			if !checked {
				rowGroup, ok := LocaleGroup(row.Locale)
				applies = known && ok && rowGroup == group
				inherits[row.Locale] = applies
			}
			if !applies {
				continue
			}
			if _, replaced := own[entry{row.DictionaryID, row.Folded}]; replaced {
				continue
			}
		}
		result = append(result, row)
	}
	return result
}

// Winners picks one row per accepted word. A project accepts what
// any of its dictionaries accepts, so a word one of them accepts in any casing
// replaces its Match case entries. Match case entries that differ in casing
// are separate words.
func Winners(rows []Word) map[string]Word {
	winners := make(map[string]Word, len(rows))
	matchCase := false
	for _, row := range rows {
		if row.MatchCase {
			matchCase = true
			continue
		}
		if existing, ok := winners[row.Folded]; !ok || wins(row, existing) {
			winners[row.Folded] = row
		}
	}
	if !matchCase {
		return winners
	}
	exact := map[string]Word{}
	for _, row := range rows {
		if !row.MatchCase {
			continue
		}
		if _, ok := winners[row.Folded]; ok {
			continue
		}
		if existing, ok := exact[row.Word]; !ok || wins(row, existing) {
			exact[row.Word] = row
		}
	}
	for word, row := range exact {
		// Entries never contain a NUL, so this can't be a folded word.
		winners["\x00"+word] = row
	}
	return winners
}

func wins(candidate, existing Word) bool {
	if candidate.Priority != existing.Priority {
		return candidate.Priority < existing.Priority
	}
	if !candidate.CreatedAt.Equal(existing.CreatedAt) {
		return candidate.CreatedAt.Before(existing.CreatedAt)
	}
	return candidate.DictionaryID < existing.DictionaryID
}

// Merge resolves the words of a project locale.
func Merge(rows []Word) Resolved {
	return Resolve(Winners(rows))
}

// Resolve sorts and caps the words that Winners picked.
func Resolve(winners map[string]Word) Resolved {
	words := make([]string, 0, len(winners))
	matchCase := map[string]struct{}{}
	for _, row := range winners {
		words = append(words, row.Word)
		if row.MatchCase {
			matchCase[row.Word] = struct{}{}
		}
	}
	collator := collate.New(language.English)
	sort.Slice(words, func(i, j int) bool { return collator.CompareString(words[i], words[j]) < 0 })
	resolved := Resolved{Words: capWords(words, matchCase), CaseSensitive: []string{}}
	for _, word := range resolved.Words {
		if _, ok := matchCase[word]; ok {
			resolved.CaseSensitive = append(resolved.CaseSensitive, word)
		}
	}
	return resolved
}

// BOLT OPTIMIZATION: Check if string is simple ASCII with no JSON special characters
// or HTML characters (<, >, &) that require escaping by Go's json.Marshal.
func isSimpleASCIIJSON(s string) bool {
	for i := 0; i < len(s); i++ {
		c := s[i]
		if c < 0x20 || c > 0x7e || c == '"' || c == '\\' || c == '<' || c == '>' || c == '&' {
			return false
		}
	}
	return true
}

// capWords keeps the words that fit the count and size limits. A
// case-sensitive word counts twice, because a response or request that carries
// the words lists it in both words and caseSensitiveWords.
func capWords(words []string, caseSensitive map[string]struct{}) []string {
	// BOLT OPTIMIZATION: Pre-allocate result slice capacity up to max resolved words.
	result := make([]string, 0, min(len(words), MaxWords))
	bytes := 2
	for _, word := range words {
		var extra int
		// BOLT OPTIMIZATION: Use zero-allocation length calculation for simple ASCII words
		// instead of invoking json.Marshal for thousands of dictionary entries.
		if isSimpleASCIIJSON(word) {
			extra = len(word) + 2
		} else {
			encoded, err := json.Marshal(word)
			if err != nil {
				break
			}
			extra = len(encoded)
		}
		if len(result) > 0 {
			extra++
		}
		if _, ok := caseSensitive[word]; ok {
			extra *= 2
		}
		if len(result) >= MaxWords || bytes+extra > MaxBytes {
			break
		}
		result = append(result, word)
		bytes += extra
	}
	return result
}
