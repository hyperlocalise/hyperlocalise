// Package termextract finds words and phrases in source texts that may be worth a place in a
// glossary: they come back often, they do not start or end with a word such as "the", and they are
// not only a part of a longer phrase. It counts and compares, and asks no AI model, so the same
// texts always give the same answer.
package termextract

import (
	"cmp"
	"math"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	// MaxWords is the most words a candidate can have.
	MaxWords = 6
	// maxExamples is how many texts a candidate shows it in.
	maxExamples = 3
	// maxTermLength bounds a candidate, in bytes. Longer ones are runs of codes, not terms.
	maxTermLength = 200

	// nestedShare hides a shorter phrase when at most this share of its uses is outside one longer
	// phrase: "cart" is noise when nearly every "cart" is in "shopping cart".
	nestedShare = 0.25
	// A capital that no sentence start explains marks a name: "Smart Cart", "OAuth".
	nameWeight = 1.5
	// Most single words in lower case are ordinary words, and in German every noun has a capital.
	plainWordWeight       = 0.5
	germanPlainWordWeight = 0.1
)

// Options are what a search looks for.
type Options struct {
	// Locale is the language of the texts.
	Locale string
	// MinOccurrences is how often a candidate has to appear, at least.
	MinOccurrences int
	// MaxWords is the most words a candidate may have.
	MaxWords int
	// Known are terms that are not candidates: those in the glossary and those people ignored.
	// Like a longer candidate, a known term hides the words that appear only inside it.
	Known []string
}

// Example is one place a candidate appears.
type Example struct {
	// Text is the index of the text.
	Text int
	// Start and End are the candidate's byte offsets in the text.
	Start, End int
}

// Candidate is a word or phrase that may be a term.
type Candidate struct {
	// Term is the candidate as it is written most often.
	Term string
	// Occurrences counts every use, and Texts the texts that use it.
	Occurrences, Texts int
	// Examples are different texts that use it.
	Examples []Example
	score    float64
}

// phraseKey is the words of a phrase, by number. Unused places are 0.
type phraseKey [MaxWords]int32

func (k phraseKey) length() int {
	for i, word := range k {
		if word == 0 {
			return i
		}
	}
	return len(k)
}

func (k phraseKey) part(from, to int) phraseKey {
	var out phraseKey
	copy(out[:], k[from:to])
	return out
}

type form struct{ total, insideSentence int }

type phrase struct {
	occurrences, texts int
	lastText           int
	examples           []Example
	forms              map[string]*form
	known              bool
	// longest is how often the longer phrase that holds this one most often appears.
	longest int
}

type numberedWord struct {
	word
	number int32
}

// Extract returns the candidates in texts, the most promising first.
func Extract(texts []string, options Options) []Candidate {
	maxWords := min(max(options.MaxWords, 1), MaxWords)
	minOccurrences := max(options.MinOccurrences, 1)
	lang := languageOf(options.Locale)

	numbers := map[string]int32{}
	counts := []int{0}
	number := func(folded string) int32 {
		n, ok := numbers[folded]
		if !ok {
			n = int32(len(counts))
			numbers[folded] = n
			counts = append(counts, 0)
		}
		return n
	}
	runs := make([][]numberedWord, len(texts))
	for i, text := range texts {
		words := lang.words(text)
		run := make([]numberedWord, len(words))
		for j, w := range words {
			n := number(w.folded)
			counts[n]++
			run[j] = numberedWord{w, n}
		}
		runs[i] = run
	}

	phrases := map[phraseKey]*phrase{}
	for _, term := range options.Known {
		words := lang.words(term)
		if len(words) == 0 || len(words) > MaxWords {
			continue
		}
		var key phraseKey
		for i, w := range words {
			key[i] = number(w.folded)
		}
		phrases[key] = &phrase{known: true, lastText: -1}
	}

	for index, run := range runs {
		for start, first := range run {
			if first.stop == stopAlways || first.stop == stopAtEdge {
				continue
			}
			var key phraseKey
			for length := 1; length <= maxWords && start+length <= len(run); length++ {
				last := run[start+length-1]
				// A phrase cannot appear more often than its rarest word.
				if length > 1 && !last.joined || last.stop == stopAlways || counts[last.number] < minOccurrences {
					break
				}
				key[length-1] = last.number
				if last.stop == stopAtEdge {
					continue
				}
				written := collapseSpace(texts[index][first.start:last.end])
				if len(written) > maxTermLength {
					break
				}
				p := phrases[key]
				if p == nil {
					p = &phrase{lastText: -1}
					phrases[key] = p
				}
				p.occurrences++
				if p.lastText != index {
					p.lastText = index
					p.texts++
				}
				if p.known {
					continue
				}
				p.addExample(texts, Example{Text: index, Start: first.start, End: last.end})
				p.addForm(written, first.sentenceStart)
			}
		}
	}

	for key, p := range phrases {
		if p.occurrences < minOccurrences && !p.known {
			delete(phrases, key)
		}
	}
	for key, p := range phrases {
		length := key.length()
		for size := 1; size < length; size++ {
			for from := 0; from+size <= length; from++ {
				if shorter := phrases[key.part(from, from+size)]; shorter != nil {
					shorter.longest = max(shorter.longest, p.occurrences)
				}
			}
		}
	}

	candidates := []Candidate{}
	for key, p := range phrases {
		alone := p.occurrences - p.longest
		if p.known || alone <= 0 || p.longest > 0 && float64(alone) <= nestedShare*float64(p.occurrences) {
			continue
		}
		length := key.length()
		term := p.mostUsedForm(lang)
		if length == 1 && !lang.canStandAlone(term) {
			continue
		}
		score := math.Log2(1+float64(length)) * float64(alone)
		switch {
		case p.isName(term):
			score *= nameWeight
		case length == 1 && lang.code == "de" && term == strings.ToLower(term):
			score *= germanPlainWordWeight
		case length == 1 && !isUnspaced(term):
			score *= plainWordWeight
		}
		candidates = append(candidates, Candidate{Term: term, Occurrences: p.occurrences, Texts: p.texts, Examples: p.examples, score: score})
	}
	slices.SortFunc(candidates, func(a, b Candidate) int {
		return cmp.Or(cmp.Compare(b.score, a.score), cmp.Compare(b.Occurrences, a.Occurrences), cmp.Compare(a.Term, b.Term))
	})
	return candidates
}

func (p *phrase) addExample(texts []string, example Example) {
	if len(p.examples) == maxExamples {
		return
	}
	for _, other := range p.examples {
		if texts[other.Text] == texts[example.Text] {
			return
		}
	}
	p.examples = append(p.examples, example)
}

func (p *phrase) addForm(written string, sentenceStart bool) {
	if p.forms == nil {
		p.forms = map[string]*form{}
	}
	f := p.forms[written]
	if f == nil {
		f = &form{}
		p.forms[written] = f
	}
	f.total++
	if !sentenceStart {
		f.insideSentence++
	}
}

// mostUsedForm picks how to write the term. The singular wins over the plural, because a glossary
// term matches its plural too. A form from inside a sentence wins over one that may only have its
// capital because a sentence starts with it.
func (p *phrase) mostUsedForm(lang language) string {
	best := ""
	for written := range p.forms {
		if best == "" || p.compareForms(lang, written, best) < 0 {
			best = written
		}
	}
	return best
}

func (p *phrase) compareForms(lang language, a, b string) int {
	singular := func(written string) int {
		if lang.isSingular(written) {
			return 1
		}
		return 0
	}
	return cmp.Or(
		cmp.Compare(singular(b), singular(a)),
		cmp.Compare(p.forms[b].insideSentence, p.forms[a].insideSentence),
		cmp.Compare(p.forms[b].total, p.forms[a].total),
		cmp.Compare(a, b),
	)
}

// isName reports whether the term's capitals say that it is a name or an abbreviation.
func (p *phrase) isName(term string) bool {
	first, size := utf8.DecodeRuneInString(term)
	if strings.IndexFunc(term[size:], unicode.IsUpper) >= 0 {
		return true
	}
	return unicode.IsUpper(first) && p.forms[term].insideSentence > 0
}

func collapseSpace(text string) string {
	if strings.IndexFunc(text, unicode.IsSpace) < 0 {
		return text
	}
	return strings.Join(strings.Fields(text), " ")
}
