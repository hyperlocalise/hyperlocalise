package previewbundle

import (
	"fmt"
	"strings"
)

// Problem codes are a stable contract: clients branch on them. Messages are for people
// and may change.
const (
	CodeArchiveInvalid        = "archive_invalid"
	CodeArchiveTooLarge       = "archive_too_large"
	CodeTooManyEntries        = "too_many_entries"
	CodeEntryTooLarge         = "entry_too_large"
	CodeExpandedTooLarge      = "expanded_too_large"
	CodeCompressionRatio      = "compression_ratio_too_high"
	CodePathInvalid           = "path_invalid"
	CodeSymlink               = "symlink_not_allowed"
	CodeEntryUnsupported      = "entry_unsupported"
	CodeEntryDuplicate        = "entry_duplicate"
	CodeFileTypeUnsupported   = "file_type_unsupported"
	CodeContentMismatch       = "content_type_mismatch"
	CodeNotUTF8               = "not_utf8"
	CodeNestedRoot            = "nested_root"
	CodeManifestMissing       = "manifest_missing"
	CodeManifestInvalid       = "manifest_invalid"
	CodeVersionUnsupported    = "version_unsupported"
	CodeEntryMissing          = "entry_missing"
	CodeHTMLInvalid           = "html_invalid"
	CodeNodeMissing           = "node_missing"
	CodeNodeDuplicate         = "node_duplicate"
	CodeResourceMissing       = "resource_missing"
	CodeResourceOutside       = "resource_outside_bundle"
	CodeResourceKind          = "resource_kind_not_allowed"
	CodeScreenshotInvalid     = "screenshot_invalid"
	CodeDigestMismatch        = "digest_mismatch"
	CodeTooManyProblemsMarker = "too_many_problems"

	// Warnings: the bundle is accepted with this content removed.
	CodeExternalResourceRemoved = "external_resource_removed"
	CodeActiveContentRemoved    = "active_content_removed"
	CodeEntryIgnored            = "entry_ignored"
)

// maxProblems keeps an error response readable when every file is wrong.
const maxProblems = 100

// Problem is one reason a bundle was refused, or one thing removed from it.
type Problem struct {
	Code string `json:"code"`
	// Path is the archive entry the problem is in, when there is one.
	Path    string `json:"path,omitempty"`
	Message string `json:"message"`
}

// ValidationError lists every problem found. A bundle with any problem is refused whole.
type ValidationError struct {
	Problems []Problem
}

func (e *ValidationError) Error() string {
	if len(e.Problems) == 0 {
		return "invalid preview bundle"
	}
	parts := make([]string, 0, min(len(e.Problems), 3))
	for i, problem := range e.Problems {
		if i == 3 {
			parts = append(parts, fmt.Sprintf("and %d more", len(e.Problems)-3))
			break
		}
		if problem.Path != "" {
			parts = append(parts, problem.Path+": "+problem.Message)
		} else {
			parts = append(parts, problem.Message)
		}
	}
	return "invalid preview bundle: " + strings.Join(parts, "; ")
}

// problemList collects problems up to maxProblems, then notes that more were cut.
type problemList struct {
	items     []Problem
	truncated bool
}

func (l *problemList) add(problems ...Problem) {
	for _, problem := range problems {
		if len(l.items) >= maxProblems {
			l.truncated = true
			return
		}
		l.items = append(l.items, problem)
	}
}

func (l *problemList) addf(code, path, format string, args ...any) {
	l.add(Problem{Code: code, Path: path, Message: fmt.Sprintf(format, args...)})
}

func (l *problemList) list() []Problem {
	if !l.truncated {
		return l.items
	}
	return append(l.items, Problem{Code: CodeTooManyProblemsMarker, Message: fmt.Sprintf("only the first %d problems are listed", maxProblems)})
}

func (l *problemList) empty() bool { return len(l.items) == 0 }
