// Package filealign pairs the texts of a source file with the texts of its translation, to make
// translation memory entries from files that were translated elsewhere.
//
// Files whose texts have keys (JSON, Android, iOS, ...) are paired by key. Documents (Word, PDF,
// Markdown, HTML, ...) are paired by the order, length and shared numbers of their texts.
package filealign

import (
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

// Segmentation is how much text of a document one pair holds.
type Segmentation string

const (
	// SegmentationParagraph keeps the parts a project splits a document into by default.
	SegmentationParagraph Segmentation = "paragraph"
	// SegmentationSentence pairs the sentences of paragraphs that belong together.
	SegmentationSentence Segmentation = "sentence"
)

// The most texts either file may have. Documents take more work per text.
const (
	MaxKeyedTexts    = 20_000
	MaxDocumentTexts = 5_000
)

var (
	// ErrUnsupported reports a file type that cannot be aligned.
	ErrUnsupported = errors.New("file type cannot be aligned")
	// ErrDifferentKinds reports a file with keys paired with a document.
	ErrDifferentKinds = errors.New("the files are of different kinds")
	// ErrNoText reports a file without text to align.
	ErrNoText = errors.New("file has no text to align")
	// ErrTooManySegments reports a file with more texts than the limit.
	ErrTooManySegments = errors.New("file has too many texts to align")
)

// File is one side of an alignment.
type File struct {
	Name    string
	Locale  string
	Content []byte
}

// Row is a source text with its translation. One side is empty when the other file has nothing
// that belongs to it.
type Row struct {
	// Key names the string, for files paired by key.
	Key    string `json:"key,omitempty"`
	Source string `json:"source"`
	Target string `json:"target"`
	// Check marks a pair that is likely wrong or not a translation.
	Check bool `json:"check"`
}

type kind int

const (
	kindUnsupported kind = iota
	kindKeyed
	kindDocument
)

var kindByExtension = map[string]kind{
	".json": kindKeyed, ".jsonc": kindKeyed, ".yaml": kindKeyed, ".yml": kindKeyed, ".arb": kindKeyed,
	".po": kindKeyed, ".strings": kindKeyed, ".stringsdict": kindKeyed, ".xcstrings": kindKeyed,
	".csv": kindKeyed, ".tsv": kindKeyed, ".xlsx": kindKeyed, ".toml": kindKeyed, ".php": kindKeyed,
	".ftl": kindKeyed, ".xml": kindKeyed, ".resx": kindKeyed, ".resw": kindKeyed,
	".properties": kindKeyed, ".ini": kindKeyed,
	".srt": kindKeyed, ".vtt": kindKeyed, ".sbv": kindKeyed,

	".docx": kindDocument, ".pptx": kindDocument, ".pdf": kindDocument, ".html": kindDocument, ".htm": kindDocument,
	".md": kindDocument, ".mdx": kindDocument, ".markdown": kindDocument, ".mdown": kindDocument,
	".mkdn": kindDocument, ".mdwn": kindDocument, ".mkd": kindDocument,
	".adoc": kindDocument, ".asciidoc": kindDocument, ".asc": kindDocument, ".txt": kindDocument,
}

func kindOf(name string) kind {
	return kindByExtension[strings.ToLower(filepath.Ext(name))]
}

// FileError says which of the two files an error is about.
type FileError struct {
	// Side is "source" or "target".
	Side string
	Err  error
}

func (e *FileError) Error() string { return fmt.Sprintf("%s file: %v", e.Side, e.Err) }
func (e *FileError) Unwrap() error { return e.Err }

// Align pairs the texts of source with those of target, in the order of the source file.
func Align(source, target File, segmentation Segmentation) ([]Row, error) {
	sourceKind, targetKind := kindOf(source.Name), kindOf(target.Name)
	if sourceKind == kindUnsupported {
		return nil, &FileError{Side: "source", Err: ErrUnsupported}
	}
	if targetKind == kindUnsupported {
		return nil, &FileError{Side: "target", Err: ErrUnsupported}
	}
	if sourceKind != targetKind {
		return nil, ErrDifferentKinds
	}
	sourceTexts, err := readTexts(source, source.Locale)
	if err != nil {
		return nil, &FileError{Side: "source", Err: err}
	}
	targetTexts, err := readTexts(target, source.Locale)
	if err != nil {
		return nil, &FileError{Side: "target", Err: err}
	}
	if sourceKind == kindKeyed {
		return alignByKey(sourceTexts, targetTexts), nil
	}
	return alignDocuments(sourceTexts, targetTexts, source.Locale, target.Locale, segmentation)
}

type text struct {
	key   string
	value string
}

// readTexts lists a file's texts in file order, or in key order when the format's parser does not
// tell the order.
func readTexts(file File, sourceLocale string) ([]text, error) {
	entries, err := translationfileparser.NewDefaultStrategy().ParseIngestEntriesWithSourceLocale(file.Name, file.Content, sourceLocale, file.Locale)
	if err != nil {
		return nil, err
	}
	type positioned struct {
		text
		position int
	}
	found := make([]positioned, 0, len(entries))
	for key, entry := range entries {
		if strings.TrimSpace(entry.Text) != "" {
			found = append(found, positioned{text{key, entry.Text}, entry.Position})
		}
	}
	if len(found) == 0 {
		return nil, ErrNoText
	}
	limit := MaxDocumentTexts
	if kindOf(file.Name) == kindKeyed {
		limit = MaxKeyedTexts
	}
	if len(found) > limit {
		return nil, ErrTooManySegments
	}
	slices.SortFunc(found, func(a, b positioned) int {
		if a.position != b.position {
			return a.position - b.position
		}
		return strings.Compare(a.key, b.key)
	})
	texts := make([]text, len(found))
	for i, entry := range found {
		texts[i] = entry.text
	}
	return texts, nil
}

func alignByKey(source, target []text) []Row {
	targetByKey := make(map[string]string, len(target))
	for _, entry := range target {
		targetByKey[entry.key] = entry.value
	}
	rows := make([]Row, 0, len(source))
	for _, entry := range source {
		translation, ok := targetByKey[entry.key]
		delete(targetByKey, entry.key)
		// The key makes a pair certain, so only a text left in the source language needs a look.
		rows = append(rows, Row{Key: entry.key, Source: entry.value, Target: translation, Check: !ok || translation == entry.value})
	}
	for _, entry := range target {
		if _, left := targetByKey[entry.key]; left {
			rows = append(rows, Row{Key: entry.key, Target: entry.value, Check: true})
		}
	}
	return rows
}

func alignDocuments(source, target []text, sourceLocale, targetLocale string, segmentation Segmentation) ([]Row, error) {
	groups := alignTexts(values(source), values(target), paragraphShapes)
	if segmentation != SegmentationSentence {
		rows := make([]Row, 0, len(groups))
		for _, group := range groups {
			rows = append(rows, group.row("\n"))
		}
		return rows, nil
	}
	rules, err := srx.LoadTemplate(srx.TemplateDefault)
	if err != nil {
		return nil, err
	}
	rows := []Row{}
	for _, group := range groups {
		sourceSentences := splitSentences(rules, group.source, sourceLocale)
		targetSentences := splitSentences(rules, group.target, targetLocale)
		if len(group.source) == 0 || len(group.target) == 0 {
			rows = append(rows, group.row("\n"))
			continue
		}
		for _, sentences := range alignTexts(sourceSentences, targetSentences, sentenceShapes) {
			row := sentences.row(" ")
			row.Check = row.Check || (group.check && len(group.source)+len(group.target) == 2)
			rows = append(rows, row)
		}
	}
	return rows, nil
}

func values(texts []text) []string {
	out := make([]string, len(texts))
	for i, entry := range texts {
		out[i] = strings.TrimSpace(entry.value)
	}
	return out
}

func splitSentences(rules *srx.Document, paragraphs []string, locale string) []string {
	var out []string
	for _, paragraph := range paragraphs {
		for _, span := range rules.Segment(paragraph, locale) {
			for _, sentence := range splitFullWidth(span.Text) {
				if sentence = strings.TrimSpace(sentence); sentence != "" {
					out = append(out, sentence)
				}
			}
		}
	}
	return out
}

// splitFullWidth splits after the full stops of Chinese and Japanese, which no space follows. The
// segmentation rules need that space.
func splitFullWidth(value string) []string {
	var out []string
	start := 0
	runes := []rune(value)
	for i, r := range runes {
		if !strings.ContainsRune("。！？", r) {
			continue
		}
		// Marks and closing quotes that follow stay with their sentence. A quote that closes
		// inside a sentence does not end it.
		if i+1 < len(runes) && strings.ContainsRune("。！？」』）”’", runes[i+1]) {
			continue
		}
		out = append(out, string(runes[start:i+1]))
		start = i + 1
	}
	return append(out, string(runes[start:]))
}
