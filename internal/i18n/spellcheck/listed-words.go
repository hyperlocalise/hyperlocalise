package spellcheck

import (
	"embed"
	"path"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

// wordFiles holds the words that the dictionary of a locale lacks. A file named
// after a language, such as es.txt, is for all of its locales. The format is in
// words/README.md.
//
//go:embed words/*.txt
var wordFiles embed.FS

const wordListDir = "words"

// koreanVerbEnding marks a Korean noun that also takes the verbs 하다 (do) and
// 되다 (become): "동기화하다" lists "동기화", "동기화하세요" and "동기화됨".
const koreanVerbEnding = "하다"

// listedWords maps each listed word to whether it is such a Korean noun.
type listedWords map[string]bool

var loadListedWords = sync.OnceValue(func() map[string]listedWords {
	files, err := wordFiles.ReadDir(wordListDir)
	if err != nil {
		panic(err) // The files are embedded.
	}
	lists := make(map[string]listedWords, len(files))
	for _, file := range files {
		data, err := wordFiles.ReadFile(path.Join(wordListDir, file.Name()))
		if err != nil {
			panic(err)
		}
		locale := strings.TrimSuffix(file.Name(), dictionaryFileExt)
		lists[locale] = parseListedWords(locale, string(data))
	}
	return lists
})

func parseListedWords(locale, data string) listedWords {
	words := listedWords{}
	for line := range strings.Lines(data) {
		word := strings.TrimSpace(line)
		if word == "" || strings.HasPrefix(word, "#") {
			continue
		}
		verb := false
		if languageOf(locale) == "ko" {
			word, verb = strings.CutSuffix(norm.NFC.String(word), koreanVerbEnding)
		}
		words[listKey(locale, word)] = verb
	}
	return words
}

// listKey is the form in which listed words of locale are compared.
func listKey(locale, word string) string {
	word = norm.NFC.String(word)
	if languageOf(locale) == "hi" {
		return foldHindi(word)
	}
	return word
}

// isListed reports whether word is on the list of locale. A listed word can
// also start with a capital or be all capitals.
func isListed(locale, word string) bool {
	lists := loadListedWords()
	return lists[locale].has(locale, word) || lists[languageOf(locale)].has(locale, word)
}

func (words listedWords) has(locale, word string) bool {
	if len(words) == 0 {
		return false
	}
	key := listKey(locale, word)
	if _, ok := words[key]; ok {
		return true
	}
	first, size := utf8.DecodeRuneInString(key)
	if !unicode.IsUpper(first) {
		return false
	}
	if _, ok := words[string(unicode.ToLower(first))+key[size:]]; ok {
		return true
	}
	if key != strings.ToUpper(key) {
		return false
	}
	lower := strings.ToLower(key)
	if _, ok := words[lower]; ok {
		return true
	}
	_, ok := words[toggleFirstCase(lower)]
	return ok
}

func languageOf(locale string) string {
	language, _, _ := strings.Cut(locale, "-")
	return language
}

// scriptOf returns the script of a locale that names one, such as "Latn" for
// "sr-Latn-RS", and "" for the others.
func scriptOf(locale string) string {
	_, rest, _ := strings.Cut(locale, "-")
	script, _, _ := strings.Cut(rest, "-")
	if len(script) != 4 {
		return ""
	}
	return script
}
