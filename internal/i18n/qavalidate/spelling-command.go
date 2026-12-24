package qavalidate

import (
	"context"
	"errors"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
)

// commandSpelling runs the hunspell command, which loads its dictionary again on every run.
type commandSpelling struct {
	// binary is empty when hunspell is not installed.
	binary   string
	registry *spellcheck.Registry
}

func newCommandSpelling() commandSpelling {
	binary, err := exec.LookPath("hunspell")
	if err != nil {
		binary = ""
	}
	return commandSpelling{binary: binary, registry: spellcheck.LoadRegistry()}
}

func (c commandSpelling) supports(locale string) bool {
	_, ok := hunspellDictionary(c.registry, locale)
	return c.binary != "" && ok
}

func (c commandSpelling) misspelled(ctx context.Context, locale string, words map[spellcheck.Word]spellcheck.Word) (map[spellcheck.Word][]string, error) {
	misspelled, err := misspelledWords(ctx, c.binary, c.registry, locale, words)
	if err != nil || len(misspelled) == 0 {
		return nil, err
	}
	dictionary, _ := hunspellDictionary(c.registry, locale)
	return suggestSpellings(ctx, c.binary, dictionary, misspelled)
}

func hunspellDictionary(registry *spellcheck.Registry, locale string) (string, bool) {
	files, err := registry.Resolve(locale)
	if err != nil {
		return "", false
	}
	dictionaryDir := os.Getenv("DICPATH")
	if dictionaryDir == "" {
		dictionaryDir = "/usr/share/hunspell"
	}
	dictionary := filepath.Join(dictionaryDir, strings.TrimSuffix(files.AffFile, filepath.Ext(files.AffFile)))
	if _, err := os.Stat(dictionary + ".aff"); err != nil {
		return "", false
	}
	return dictionary, true
}

// misspelledWords returns the words that spellcheck.IsCorrect refuses. It
// collects everything IsCorrect looks up first, so Hunspell runs once for each
// dictionary.
func misspelledWords(ctx context.Context, binary string, registry *spellcheck.Registry, locale string, words map[spellcheck.Word]spellcheck.Word) (map[spellcheck.Word]spellcheck.Word, error) {
	var siblings []string
	for _, sibling := range registry.Siblings(locale) {
		if _, ok := hunspellDictionary(registry, sibling); ok {
			siblings = append(siblings, sibling)
		}
	}

	lookups := map[string]map[string]struct{}{}
	for _, word := range words {
		_, err := spellcheck.IsCorrect(locale, siblings, word, func(dictionary, text string) (bool, error) {
			if lookups[dictionary] == nil {
				lookups[dictionary] = map[string]struct{}{}
			}
			lookups[dictionary][text] = struct{}{}
			return false, nil
		})
		if err != nil {
			return nil, err
		}
	}

	unknown := make(map[string]map[string]struct{}, len(lookups))
	for lookupLocale, texts := range lookups {
		dictionary, ok := hunspellDictionary(registry, lookupLocale)
		if !ok {
			unknown[lookupLocale] = texts
			continue
		}
		found, err := listUnknownWords(ctx, binary, dictionary, slices.Sorted(maps.Keys(texts)))
		if err != nil {
			return nil, err
		}
		unknown[lookupLocale] = found
	}

	misspelled := map[spellcheck.Word]spellcheck.Word{}
	for key, word := range words {
		correct, err := spellcheck.IsCorrect(locale, siblings, word, func(dictionary, text string) (bool, error) {
			_, isUnknown := unknown[dictionary][text]
			return !isUnknown, nil
		})
		if err != nil {
			return nil, err
		}
		if !correct {
			misspelled[key] = word
		}
	}
	return misspelled, nil
}

// listUnknownWords returns the words Hunspell does not have. It makes no
// suggestions, which take most of Hunspell's time.
func listUnknownWords(ctx context.Context, binary, dictionary string, words []string) (map[string]struct{}, error) {
	output, err := hunspellCommand(ctx, binary, "-l", dictionary, words).Output()
	if err != nil {
		return nil, err
	}
	unknown := map[string]struct{}{}
	for line := range strings.Lines(string(output)) {
		unknown[strings.TrimSpace(line)] = struct{}{}
	}
	return unknown, nil
}

// hunspellCommand checks each word whole. By default Hunspell splits words at
// characters the dictionary does not list, so Italian "dell'area" would be
// "dell" and "area". With -1 it takes the text before the first tab as one word.
func hunspellCommand(ctx context.Context, binary, mode, dictionary string, words []string) *exec.Cmd {
	command := exec.CommandContext(ctx, binary, mode, "-1", "-i", "UTF-8", "-d", dictionary)
	command.Stdin = strings.NewReader(strings.Join(words, "\t\n") + "\t\n")
	return command
}

func suggestSpellings(ctx context.Context, binary, dictionary string, misspelled map[spellcheck.Word]spellcheck.Word) (map[spellcheck.Word][]string, error) {
	unique := make(map[string]struct{}, len(misspelled))
	for _, word := range misspelled {
		unique[word.Text] = struct{}{}
	}
	output, err := runHunspell(ctx, binary, dictionary, slices.Sorted(maps.Keys(unique)))
	if err != nil {
		return nil, err
	}
	issues := make(map[spellcheck.Word][]string, len(misspelled))
	for key, word := range misspelled {
		if suggestions, ok := output[word.Text]; ok {
			issues[key] = suggestions
		}
	}
	return issues, nil
}

func runHunspell(ctx context.Context, binary, dictionary string, words []string) (map[string][]string, error) {
	output, err := hunspellCommand(ctx, binary, "-a", dictionary, words).Output()
	if err != nil {
		return nil, err
	}
	lines := strings.Split(strings.ReplaceAll(string(output), "\r\n", "\n"), "\n")
	if len(lines) == 0 {
		return nil, errors.New("empty hunspell output")
	}
	result := map[string][]string{}
	index := 0
	for _, line := range lines[1:] {
		line = strings.TrimSpace(line)
		if line == "" {
			if index < len(words) {
				index++
			}
			continue
		}
		if index >= len(words) {
			break
		}
		if strings.HasPrefix(line, "# ") {
			result[words[index]] = []string{}
			continue
		}
		if strings.HasPrefix(line, "& ") {
			parts := strings.SplitN(line, ": ", 2)
			suggestions := []string{}
			if len(parts) == 2 {
				suggestions = strings.Split(parts[1], ", ")
			}
			result[words[index]] = firstSuggestions(suggestions)
		}
	}
	return result, nil
}
