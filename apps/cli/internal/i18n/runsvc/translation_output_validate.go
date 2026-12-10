package runsvc

import (
	"path/filepath"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

// acceptTranslatedOutput recovers markdown HLMDPH tokens when the model wrote
// real markdown, then runs post-translate checks. The returned string is what
// must be stored so marshal can expand tokens instead of falling back to English.
func acceptTranslatedOutput(task Task, translated string) (string, error) {
	accepted := translated
	if segmentvalidate.KindForSourcePath(task.SourcePath) == segmentvalidate.FormatMarkdown {
		recovered, err := translationfileparser.RecoverMarkdownInternalPlaceholders(task.SourceText, translated)
		if err != nil {
			return "", validationErrorFromSegment(err)
		}
		accepted = recovered
	}
	if err := validateTranslatedOutput(task, accepted); err != nil {
		return "", err
	}
	if err := translationfileparser.ValidateMarkdownRenderable(task.SourceText, accepted, task.markdownLiterals); err != nil {
		return "", validationErrorFromSegment(err)
	}
	return accepted, nil
}

// markdownPlaceholderLiterals reads the placeholder markup of a Markdown or MDX source. Other
// sources have none.
func (s *Service) markdownPlaceholderLiterals(sourcePath string) map[string]string {
	if segmentvalidate.KindForSourcePath(sourcePath) != segmentvalidate.FormatMarkdown {
		return nil
	}
	content, err := s.readProjectFile(sourcePath)
	if err != nil {
		return nil
	}
	return translationfileparser.MarkdownPlaceholderLiterals(content, strings.EqualFold(filepath.Ext(sourcePath), ".mdx"))
}

// acceptPrefilledEntry checks a reused translation (translation memory, machine translation or an
// earlier edit) the way a model's markdown output is checked, before it is staged. Reused values
// skip the model, so without this a broken one is first caught when the whole file is composed,
// and the parity retry then retranslates the file's segments. Markdown is checked in full and HTML
// only for its inline-tag placeholders, which the renderer needs to write the value at all: other
// checks (ICU plural categories, for one) can reject valid human translations.
func acceptPrefilledEntry(task Task, value string) (string, bool) {
	switch segmentvalidate.KindForSourcePath(task.SourcePath) {
	case segmentvalidate.FormatMarkdown:
	case segmentvalidate.FormatHTML:
		return value, translationfileparser.ValidateHTMLInternalPlaceholders(task.SourceText, value) == nil
	default:
		return value, true
	}
	accepted, err := acceptTranslatedOutput(task, value)
	if err != nil {
		return "", false
	}
	return accepted, true
}

// validateTranslatedOutput runs all applicable post-translate checks for the task's source path kind.
//
//   - Markdown / MDX: cheap single-line-segment block-structure heuristic, then internal HLMDPH sentinel multiset (ICU rules are not applied; see check command). Full composed files still use AST parity at flush.
//   - HTML: inline-tag placeholders the renderer needs, normalized HTML tag-name sequence, no new raw HTML, then ICU invariant on the segment text.
//   - Liquid: internal Liquid/HTML sentinel multiset, then ICU invariant on the segment text.
//   - Everything else: ICU MessageFormat / placeholder parity via validateTranslatedInvariant.
func validateTranslatedOutput(task Task, translated string) error {
	return validationErrorFromSegment(
		segmentvalidate.FirstValidationError(task.SourcePath, task.SourceText, translated),
	)
}

func validationErrorFromSegment(err error) error {
	if err == nil {
		return nil
	}
	msg := err.Error()
	if strings.Contains(msg, "translation invariant violation") {
		return &invariantViolationError{msg: msg}
	}
	return &postTranslateValidationError{msg: msg}
}
