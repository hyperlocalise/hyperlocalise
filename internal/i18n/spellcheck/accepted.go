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
type AcceptedWords struct {
	folded map[string]struct{}
	// phrases holds the folded phrases by their phraseKey.
	phrases map[string][]string
}

func NewAcceptedWords(words []string) AcceptedWords {
	unique := make(map[string]struct{}, len(words))
	for _, word := range words {
		normalized, ok := NormalizeWord(word)
		if !ok {
			continue
		}
		unique[FoldWord(normalized)] = struct{}{}
	}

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

	return indexAcceptedWords(unique)
}

// NewPolicyWords accepts every entry of a hand-written policy, with no length
// or count limit. It keeps entries NormalizeWord refuses, such as Persian and
// Indic words with a zero-width joiner, which Tokenize returns whole.
func NewPolicyWords(words []string) AcceptedWords {
	unique := make(map[string]struct{}, len(words))
	for _, word := range words {
		if folded := FoldWord(strings.Join(strings.Fields(word), " ")); folded != "" {
			unique[folded] = struct{}{}
		}
	}
	return indexAcceptedWords(unique)
}

func indexAcceptedWords(unique map[string]struct{}) AcceptedWords {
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

	return AcceptedWords{folded: unique, phrases: phrases}
}

func (a AcceptedWords) Empty() bool {
	return len(a.folded) == 0
}

func (a AcceptedWords) Len() int {
	return len(a.folded)
}

func (a AcceptedWords) Accept(word string) bool {
	if len(a.folded) == 0 {
		return false
	}
	_, ok := a.folded[FoldWord(word)]
	return ok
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

func foldText(folded string) string {
	if !norm.NFC.IsNormalString(folded) {
		folded = norm.NFC.String(folded)
	}
	folded = strings.ToLower(folded)
	if strings.ContainsAny(folded, "\u2019\u02BC\u2010\u2011") {
		folded = apostropheFolder.Replace(folded)
	}
	return folded
}

// NormalizeWord returns a dictionary entry as it is stored: trimmed, NFC, and
// with each run of spaces made one space. It reports false for an entry that is
// too long, has no letter or digit, or has a character other than letters,
// marks, digits, spaces, apostrophes, hyphens, '.' and '&'.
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
		case unicode.IsMark(r) || isApostrophe(r) || isHyphen(r) || r == ' ' || r == '.' || r == '&':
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
