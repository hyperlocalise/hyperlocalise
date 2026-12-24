package memoryinterchange

import (
	"cmp"
	"encoding/csv"
	"io"
	"slices"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
)

// FileLocale is one language of an import file and how many of its units use it.
type FileLocale struct {
	Locale string `json:"locale"`
	// SourceUnits and TargetUnits count the units with the language on each side.
	SourceUnits int `json:"sourceUnits"`
	TargetUnits int `json:"targetUnits"`
	// SuggestedLocale is the regional locale the workspace uses for a bare language such as "fr".
	SuggestedLocale string `json:"suggestedLocale,omitempty"`
}

// FileLocales lists the languages of a file: the source languages first, then the others, each with
// the most units first.
func FileLocales(candidates []Candidate) []FileLocale {
	byLocale := map[string]*FileLocale{}
	count := func(locale string) *FileLocale {
		if byLocale[locale] == nil {
			byLocale[locale] = &FileLocale{Locale: locale}
		}
		return byLocale[locale]
	}
	for _, candidate := range candidates {
		count(candidate.SourceLocale).SourceUnits++
		count(candidate.TargetLocale).TargetUnits++
	}
	locales := make([]FileLocale, 0, len(byLocale))
	for _, locale := range byLocale {
		locales = append(locales, *locale)
	}
	slices.SortFunc(locales, func(a, b FileLocale) int {
		return cmp.Or(
			cmp.Compare(b.SourceUnits, a.SourceUnits),
			cmp.Compare(b.TargetUnits, a.TargetUnits),
			cmp.Compare(a.Locale, b.Locale),
		)
	})
	return locales
}

// LocaleMapping maps a file's language to the locale its units are saved in, or to nil to leave
// its units out. A language it does not name keeps its own locale.
type LocaleMapping map[string]*string

// Apply renames the candidates' languages and returns the units it leaves out as skips.
func (m LocaleMapping) Apply(candidates []Candidate) (kept []Candidate, skipped []PlannedImport) {
	if len(m) == 0 {
		return candidates, nil
	}
	kept = make([]Candidate, 0, len(candidates))
	for _, candidate := range candidates {
		source, sourceKept := m.locale(candidate.SourceLocale)
		target, targetKept := m.locale(candidate.TargetLocale)
		skip := PlannedImport{Candidate: candidate, Action: ImportActionSkip}
		switch {
		case !sourceKept:
			skip.SkipReason, skip.SkipLocale = SkipReasonLocaleSkipped, candidate.SourceLocale
		case !targetKept:
			skip.SkipReason, skip.SkipLocale = SkipReasonLocaleSkipped, candidate.TargetLocale
		case source == target && candidate.SourceLocale != candidate.TargetLocale:
			skip.SkipReason = SkipReasonSameLocale
		default:
			candidate.SourceLocale, candidate.TargetLocale = source, target
			kept = append(kept, candidate)
			continue
		}
		skipped = append(skipped, skip)
	}
	return kept, skipped
}

func (m LocaleMapping) locale(fileLocale string) (string, bool) {
	mapped, ok := m[fileLocale]
	switch {
	case !ok:
		return fileLocale, true
	case mapped == nil:
		return "", false
	default:
		return *mapped, true
	}
}

// ImportChange is what an import does to the memory with one unit.
type ImportChange string

const (
	ImportChangeNew       ImportChange = "new"
	ImportChangeUpdated   ImportChange = "updated"
	ImportChangeUnchanged ImportChange = "unchanged"
	ImportChangeSkipped   ImportChange = "skipped"
)

// Change tells what the planned unit does under the import's options. An update that writes the
// entry's own text and status again counts as unchanged.
func (p PlannedImport) Change(options ImportOptions) ImportChange {
	switch p.Action {
	case ImportActionCreate, ImportActionVariant:
		return ImportChangeNew
	case ImportActionUpdate:
		existing := p.Existing
		if existing != nil && existing.SourceLocale == p.Candidate.SourceLocale && existing.SourceText == p.Candidate.SourceText &&
			existing.TargetText == p.Candidate.TargetText && existing.ReviewStatus == options.StatusFor(p.Candidate) {
			return ImportChangeUnchanged
		}
		return ImportChangeUpdated
	default:
		if p.SkipReason == SkipReasonUnchanged {
			return ImportChangeUnchanged
		}
		return ImportChangeSkipped
	}
}

// SkippedUnits is how many units one reason kept out.
type SkippedUnits struct {
	Reason string `json:"reason"`
	// Locale is the file language, for SkipReasonLocaleSkipped.
	Locale string `json:"locale,omitempty"`
	Units  int    `json:"units"`
	// Rows are the first rows, or units of an XML file, in the file's order.
	Rows []int `json:"rows,omitempty"`
}

// maxSkippedRows bounds the row numbers of one reason. The skipped-row report has every row.
const maxSkippedRows = 50

// ImportSummary counts what an import does, or did, with every unit of its file.
type ImportSummary struct {
	New            int            `json:"new"`
	Updated        int            `json:"updated"`
	Unchanged      int            `json:"unchanged"`
	Skipped        int            `json:"skipped"`
	SkippedReasons []SkippedUnits `json:"skippedReasons"`
}

// Skip adds units that were left out for a reason, with their rows when they are known.
func (s *ImportSummary) Skip(reason, locale string, units int, rows ...int) {
	if units <= 0 {
		return
	}
	s.Skipped += units
	i := slices.IndexFunc(s.SkippedReasons, func(skipped SkippedUnits) bool {
		return skipped.Reason == reason && skipped.Locale == locale
	})
	if i < 0 {
		i = len(s.SkippedReasons)
		s.SkippedReasons = append(s.SkippedReasons, SkippedUnits{Reason: reason, Locale: locale})
	}
	skipped := &s.SkippedReasons[i]
	skipped.Units += units
	for _, row := range rows {
		// A TMX unit with several languages can be skipped more than once.
		if len(skipped.Rows) < maxSkippedRows && !slices.Contains(skipped.Rows, row) {
			skipped.Rows = append(skipped.Rows, row)
		}
	}
}

// skippedUnitCodes are the diagnostics a parser writes for a unit it leaves out. Its other
// diagnostics are about the file, or about a unit that is imported.
var skippedUnitCodes = map[string]bool{"invalid_locale": true, "missing_text": true, "invalid_tu": true}

// SkipsUnit reports whether the issue stands for units that were not imported.
func (i Issue) SkipsUnit() bool { return skippedUnitCodes[i.Code] }

// SummarizeImport counts the planned units, with the units left out before planning, and the units
// the parser refused.
func SummarizeImport(planned []PlannedImport, parserIssues []Issue, options ImportOptions) ImportSummary {
	summary := ImportSummary{SkippedReasons: []SkippedUnits{}}
	for _, item := range planned {
		switch item.Change(options) {
		case ImportChangeNew:
			summary.New++
		case ImportChangeUpdated:
			summary.Updated++
		case ImportChangeUnchanged:
			summary.Unchanged++
		case ImportChangeSkipped:
			summary.Skip(string(item.SkipReason), item.SkipLocale, 1, item.Candidate.UnitIndex)
		}
	}
	for _, issue := range parserIssues {
		if issue.SkipsUnit() {
			var rows []int
			if issue.UnitIndex != nil {
				rows = []int{*issue.UnitIndex}
			}
			summary.Skip(issue.Code, "", max(issue.Units, 1), rows...)
		}
	}
	slices.SortStableFunc(summary.SkippedReasons, func(a, b SkippedUnits) int { return cmp.Compare(b.Units, a.Units) })
	return summary
}

const (
	sampleChangesPerKind = 4
	// sampleTextLength keeps the counts JSON small: every page that lists imports reads it.
	sampleTextLength = 200
)

// SampleChange is one unit shown on the review page.
type SampleChange struct {
	Change         ImportChange `json:"change"`
	Reason         string       `json:"reason,omitempty"`
	SourceLocale   string       `json:"sourceLocale"`
	TargetLocale   string       `json:"targetLocale"`
	SourceText     string       `json:"sourceText"`
	TargetText     string       `json:"targetText"`
	PreviousTarget string       `json:"previousTargetText,omitempty"`
}

// SampleChanges returns the first few new, updated and skipped units, in the file's order.
func SampleChanges(planned []PlannedImport, options ImportOptions) []SampleChange {
	samples := []SampleChange{}
	taken := map[ImportChange]int{}
	for _, item := range planned {
		change := item.Change(options)
		if change == ImportChangeUnchanged || taken[change] >= sampleChangesPerKind {
			continue
		}
		taken[change]++
		sample := SampleChange{
			Change: change, SourceLocale: item.Candidate.SourceLocale, TargetLocale: item.Candidate.TargetLocale,
			SourceText: shortenSample(item.Candidate.SourceText), TargetText: shortenSample(item.Candidate.TargetText),
		}
		if change == ImportChangeSkipped {
			sample.Reason = string(item.SkipReason)
		}
		if item.Existing != nil && item.Existing.TargetText != item.Candidate.TargetText {
			sample.PreviousTarget = shortenSample(item.Existing.TargetText)
		}
		samples = append(samples, sample)
	}
	return samples
}

func shortenSample(text string) string {
	runes := []rune(text)
	if len(runes) <= sampleTextLength {
		return text
	}
	return string(runes[:sampleTextLength]) + "…"
}

var skipReasonText = map[ImportSkipReason]string{
	IMPORT_SKIP_REASON_SOURCE_EXISTS: "The memory already has a different translation of this source.",
	SkipReasonUnchanged:              "The memory already has this translation.",
	SkipReasonRepeated:               "An earlier unit of the file has the same source.",
	SkipReasonKeyConflict:            "The unit's key and its source belong to two different entries.",
	SkipReasonLocaleSkipped:          "You chose to skip this language.",
	SkipReasonSameLocale:             "The source and target languages are mapped to the same locale.",
	SkipReasonOverLimit:              "The file has more units than one import reads.",
}

// WriteImportReport writes a CSV with one line for each unit of the file and what the import does
// with it, in the file's order. With skippedOnly it leaves out the units that need no correction.
func WriteImportReport(w io.Writer, planned []PlannedImport, parserIssues []Issue, options ImportOptions, skippedOnly bool) error {
	type line struct {
		unit  int
		plan  *PlannedImport
		issue *Issue
	}
	lines := make([]line, 0, len(planned)+len(parserIssues))
	for i := range planned {
		if skippedOnly && planned[i].Change(options) != ImportChangeSkipped {
			continue
		}
		lines = append(lines, line{unit: planned[i].Candidate.UnitIndex, plan: &planned[i]})
	}
	for i := range parserIssues {
		if issue := &parserIssues[i]; issue.SkipsUnit() {
			// A line for several units has no number and goes last.
			unit := int(^uint(0) >> 1)
			if issue.UnitIndex != nil {
				unit = *issue.UnitIndex
			}
			lines = append(lines, line{unit: unit, issue: issue})
		}
	}
	slices.SortStableFunc(lines, func(a, b line) int { return cmp.Compare(a.unit, b.unit) })

	if _, err := io.WriteString(w, "\ufeff"); err != nil {
		return err
	}
	writer := csv.NewWriter(w)
	writer.UseCRLF = true
	if err := writer.Write([]string{"row_or_unit", "change", "reason", "source_locale", "target_locale", "source_text", "target_text", "previous_target_text"}); err != nil {
		return err
	}
	for _, l := range lines {
		cells := make([]string, 8)
		if l.issue != nil {
			if l.issue.UnitIndex != nil {
				cells[0] = strconv.Itoa(*l.issue.UnitIndex)
			}
			cells[1], cells[2] = string(ImportChangeSkipped), strings.TrimSpace(l.issue.Message)
		} else {
			candidate := l.plan.Candidate
			cells = []string{
				strconv.Itoa(candidate.UnitIndex), string(l.plan.Change(options)), skipReasonText[l.plan.SkipReason],
				candidate.SourceLocale, candidate.TargetLocale, candidate.SourceText, candidate.TargetText, "",
			}
			if existing := l.plan.Existing; existing != nil && existing.TargetText != candidate.TargetText {
				cells[7] = existing.TargetText
			}
		}
		if err := writer.Write(csvsafe.EscapeRow(cells)); err != nil {
			return err
		}
	}
	writer.Flush()
	return writer.Error()
}

// ImportReportKey is where the worker stores an import's change report, in the location that holds
// the uploaded file. counts.reportReady tells whether it is there.
func ImportReportKey(memoryID, attemptID string) string {
	return "memory-interchange/reports/" + memoryID + "/" + attemptID + ".csv"
}

// ImportSkippedReportKey is where the worker stores the lines of the skipped units alone, once the
// import has run. counts.skippedReportReady tells whether it is there.
func ImportSkippedReportKey(memoryID, attemptID string) string {
	return "memory-interchange/reports/" + memoryID + "/" + attemptID + "-skipped.csv"
}
