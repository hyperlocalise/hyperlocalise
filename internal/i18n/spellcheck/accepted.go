package spellcheck

import (
	"bufio"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

const (
	MaxWordLength     = 64
	MaxLibraryWords   = 20_000
	MaxResolvedWords  = 5_000
	dictionaryFileExt = ".txt"
)

// localeFilePattern matches BCP 47-like tags used as dictionary filenames.
var localeFilePattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]*$`)

// AcceptedWords is a set of dictionary entries. An entry is one word, or a
// phrase: anything Tokenize would split or never return whole, such as
// "Hyper Localise", "Node.js", "AT&T" and "Windows 11".
//
// Entries match in any casing, except the case-sensitive ones, which match only
// as written: "iPhone" does not accept "iphone".
type AcceptedWords struct {
	folded entrySet
	exact  entrySet
	// exactFolded holds the entries of exact in lower case.
	exactFolded entrySet
}

// entrySet holds entries in the form text is compared in.
type entrySet struct {
	words map[string]struct{}
	// phrases holds the entries that are phrases by their phraseKey.
	phrases map[string][]string
}

func NewAcceptedWords(words []string) AcceptedWords {
	return NewAcceptedWordsWithCase(words, nil)
}

// NewAcceptedWordsWithCase accepts words in any casing, and caseSensitive only
// as written. An entry in both lists is case-sensitive, so callers can keep
// sending every entry in words to a reader that knows only that list.
func NewAcceptedWordsWithCase(words, caseSensitive []string) AcceptedWords {
	normalize := func(word string) string {
		normalized, _ := NormalizeWord(word)
		return normalized
	}
	folded, exact := splitByCase(words, caseSensitive, normalize)
	return newAcceptedWords(capEntries(folded), capEntries(exact))
}

// splitByCase returns the folded entries of words that are not also in
// caseSensitive, and the exact entries of caseSensitive. normalize returns ""
// for an entry to leave out.
func splitByCase(words, caseSensitive []string, normalize func(string) string) (folded, exact map[string]struct{}) {
	exact = make(map[string]struct{}, len(caseSensitive))
	for _, word := range caseSensitive {
		if normalized := normalize(word); normalized != "" {
			exact[exactWord(normalized)] = struct{}{}
		}
	}
	folded = make(map[string]struct{}, len(words))
	for _, word := range words {
		normalized := normalize(word)
		if normalized == "" {
			continue
		}
		if _, ok := exact[exactWord(normalized)]; ok {
			continue
		}
		folded[FoldWord(normalized)] = struct{}{}
	}
	return folded, exact
}

// capEntries keeps the first MaxResolvedWords entries in sort order.
func capEntries(unique map[string]struct{}) map[string]struct{} {
	if len(unique) > MaxResolvedWords {
		keys := make([]string, 0, len(unique))
		for key := range unique {
			keys = append(keys, key)
		}
		sort.Strings(keys)
		capped := make(map[string]struct{}, MaxResolvedWords)
		for _, key := range keys[:MaxResolvedWords] {
			capped[key] = struct{}{}
		}
		unique = capped
	}
	return unique
}

// NewPolicyWords accepts every entry of a hand-written policy, with no length
// or count limit. It keeps entries NormalizeWord refuses, such as Persian and
// Indic words with a zero-width joiner, which Tokenize returns whole.
// caseSensitive entries are accepted only as written, as in
// NewAcceptedWordsWithCase.
func NewPolicyWords(words, caseSensitive []string) AcceptedWords {
	folded, exact := splitByCase(words, caseSensitive, func(word string) string {
		return strings.Join(strings.Fields(word), " ")
	})
	return newAcceptedWords(folded, exact)
}

func newAcceptedWords(folded, exact map[string]struct{}) AcceptedWords {
	exactFolded := make(map[string]struct{}, len(exact))
	for entry := range exact {
		exactFolded[FoldWord(entry)] = struct{}{}
	}
	return AcceptedWords{folded: indexEntries(folded), exact: indexEntries(exact), exactFolded: indexEntries(exactFolded)}
}

func indexEntries(unique map[string]struct{}) entrySet {
	var phrases map[string][]string
	for entry := range unique {
		if !isPhrase(entry) {
			continue
		}
		if phrases == nil {
			phrases = make(map[string][]string)
		}
		key := phraseKey(entry)
		phrases[key] = append(phrases[key], entry)
	}

	return entrySet{words: unique, phrases: phrases}
}

func (a AcceptedWords) Empty() bool {
	return a.Len() == 0
}

func (a AcceptedWords) Len() int {
	return len(a.folded.words) + len(a.exact.words)
}

func (a AcceptedWords) Accept(word string) bool {
	if len(a.exact.words) > 0 {
		if _, ok := a.exact.words[exactWord(word)]; ok {
			return true
		}
	}
	if len(a.folded.words) == 0 {
		return false
	}
	_, ok := a.folded.words[FoldWord(word)]
	return ok
}

// requiresOtherCase reports whether a case-sensitive entry spells word with
// other capitals, so only that spelling is right: "iPhone", not "iphone".
func (a AcceptedWords) requiresOtherCase(word string) bool {
	if len(a.exactFolded.words) == 0 {
		return false
	}
	if _, ok := a.exactFolded.words[FoldWord(word)]; !ok {
		return false
	}
	return !a.Accept(word)
}

func Accept(word string, accepted AcceptedWords) bool {
	return accepted.Accept(word)
}

// apostropheFolder maps typographic apostrophes and hyphens to ASCII so a
// word accepted as "don't" also accepts "don’t" in the text, and vice versa.
var apostropheFolder = strings.NewReplacer(
	"\u2019", "'",
	"\u02BC", "'",
	"\u2010", "-",
	"\u2011", "-",
)

// FoldWord returns the case-, normalization- and apostrophe-insensitive key
// used to compare words against accepted dictionary entries.
func FoldWord(word string) string {
	return foldText(strings.TrimSpace(word))
}

// exactWord is FoldWord without the case folding.
func exactWord(word string) string {
	return exactText(strings.TrimSpace(word))
}

func foldText(text string) string {
	return strings.ToLower(exactText(text))
}

func exactText(text string) string {
	if !norm.NFC.IsNormalString(text) {
		text = norm.NFC.String(text)
	}
	if strings.ContainsAny(text, "\u2019\u02BC\u2010\u2011") {
		text = apostropheFolder.Replace(text)
	}
	return text
}

// NormalizeWord returns a dictionary entry as it is stored: trimmed, NFC, and
// with each run of spaces made one space. It reports false for an entry that is
// too long, has no letter or digit, or has a character other than letters,
// marks, digits, spaces, apostrophes, hyphens, '.', '&' and the Catalan '·'.
func NormalizeWord(word string) (string, bool) {
	normalized := norm.NFC.String(strings.Join(strings.Fields(word), " "))
	if utf8.RuneCountInString(normalized) > MaxWordLength {
		return "", false
	}

	hasWordChar := false
	for _, r := range normalized {
		switch {
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			hasWordChar = true
		case unicode.IsMark(r) || isApostrophe(r) || isHyphen(r) || r == ' ' || r == '.' || r == '&' || r == middleDot:
		default:
			return "", false
		}
	}
	if !hasWordChar {
		return "", false
	}
	return normalized, true
}

func LoadAcceptedWordsFromDir(dir, locale string) (AcceptedWords, error) {
	if strings.TrimSpace(dir) == "" {
		return AcceptedWords{}, nil
	}

	filename, err := dictionaryFilename(locale)
	if err != nil {
		return AcceptedWords{}, err
	}

	path := filepath.Join(dir, filename)
	content, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return AcceptedWords{}, nil
		}
		return AcceptedWords{}, fmt.Errorf("read dictionary %q: %w", path, err)
	}

	return ParseAcceptedWordsFile(string(content)), nil
}

func ParseAcceptedWordsFile(content string) AcceptedWords {
	scanner := bufio.NewScanner(strings.NewReader(content))
	words := make([]string, 0)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if word, ok := NormalizeWord(line); ok {
			words = append(words, word)
		}
	}
	return NewAcceptedWords(words)
}

func dictionaryFilename(locale string) (string, error) {
	trimmed := strings.TrimSpace(locale)
	if trimmed == "" || !localeFilePattern.MatchString(trimmed) {
		return "", fmt.Errorf("invalid dictionary locale %q", locale)
	}
	return trimmed + dictionaryFileExt, nil
}
