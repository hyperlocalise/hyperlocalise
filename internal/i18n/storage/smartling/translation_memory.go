package smartling

import (
	"cmp"
	"context"
	"encoding/csv"
	"encoding/xml"
	"fmt"
	"io"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
)

// TranslationMemoryDownloadRequest identifies the Smartling translation memory to export.
type TranslationMemoryDownloadRequest struct {
	AccountUID           string
	TranslationMemoryUID string
	SourceLanguage       string
	TargetLanguages      []string
}

// TranslationMemoryDownloadResult summarizes a Smartling translation memory export.
type TranslationMemoryDownloadResult struct {
	Rows     int
	Segments int
}

var smartlingTMCSVHeader = []string{
	"tm_uid",
	"entry_uid",
	"source_locale",
	"target_locale",
	"source_text",
	"target_text",
}

func (req TranslationMemoryDownloadRequest) validate(w io.Writer) error {
	switch {
	case strings.TrimSpace(req.AccountUID) == "":
		return fmt.Errorf("smartling tm download: account uid is required")
	case strings.TrimSpace(req.TranslationMemoryUID) == "":
		return fmt.Errorf("smartling tm download: tm uid is required")
	case strings.TrimSpace(req.SourceLanguage) == "":
		return fmt.Errorf("smartling tm download: source language is required")
	case w == nil:
		return fmt.Errorf("smartling tm download: writer is nil")
	}
	return nil
}

// WriteTranslationMemoryCSV downloads Smartling translation memory entries and writes them as stable CSV.
func (c *HTTPClient) WriteTranslationMemoryCSV(ctx context.Context, req TranslationMemoryDownloadRequest, w io.Writer) (TranslationMemoryDownloadResult, error) {
	if err := req.validate(w); err != nil {
		return TranslationMemoryDownloadResult{}, err
	}
	file, err := c.exportTranslationMemory(ctx, req)
	if err != nil {
		return TranslationMemoryDownloadResult{}, err
	}
	var units []tmxUnit
	if file != nil {
		defer func() { _ = file.Close() }()
		if err := readTMX(file, func(unit tmxUnit) { units = append(units, unit) }); err != nil {
			return TranslationMemoryDownloadResult{}, err
		}
	}
	rows := smartlingTMCSVRows(req, units)

	writer := csv.NewWriter(w)
	if err := writer.Write(smartlingTMCSVHeader); err != nil {
		return TranslationMemoryDownloadResult{}, fmt.Errorf("write smartling tm csv header: %w", err)
	}
	for _, row := range rows {
		if err := writer.Write(csvsafe.EscapeRow(row)); err != nil {
			return TranslationMemoryDownloadResult{}, fmt.Errorf("write smartling tm csv row: %w", err)
		}
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		return TranslationMemoryDownloadResult{}, fmt.Errorf("flush smartling tm csv: %w", err)
	}

	return TranslationMemoryDownloadResult{Rows: len(rows), Segments: len(units)}, nil
}

func smartlingTMCSVRows(req TranslationMemoryDownloadRequest, units []tmxUnit) [][]string {
	units = slices.Clone(units)
	slices.SortStableFunc(units, func(left, right tmxUnit) int { return cmp.Compare(left.ID, right.ID) })

	var rows [][]string
	for _, unit := range units {
		isSource := func(variant tmxVariant) bool {
			return strings.EqualFold(variant.Language, strings.TrimSpace(req.SourceLanguage))
		}
		index := slices.IndexFunc(unit.Variants, isSource)
		if index < 0 {
			continue
		}
		source := unit.Variants[index]
		targets := slices.Delete(slices.Clone(unit.Variants), index, index+1)
		slices.SortStableFunc(targets, func(left, right tmxVariant) int { return cmp.Compare(left.Language, right.Language) })
		for _, target := range targets {
			rows = append(rows, []string{
				req.TranslationMemoryUID, unit.ID, source.Language, target.Language, string(source.Segment), string(target.Segment),
			})
		}
	}
	return rows
}

// WriteTranslationMemoryTMX writes the TMX file that Smartling exports for a translation memory.
func (c *HTTPClient) WriteTranslationMemoryTMX(ctx context.Context, req TranslationMemoryDownloadRequest, w io.Writer) (TranslationMemoryDownloadResult, error) {
	if err := req.validate(w); err != nil {
		return TranslationMemoryDownloadResult{}, err
	}
	file, err := c.exportTranslationMemory(ctx, req)
	if err != nil {
		return TranslationMemoryDownloadResult{}, err
	}
	if file == nil {
		return TranslationMemoryDownloadResult{}, writeEmptyTMX(w, req.SourceLanguage)
	}
	defer func() { _ = file.Close() }()

	var result TranslationMemoryDownloadResult
	err = readTMX(io.TeeReader(file, w), func(unit tmxUnit) {
		result.Segments++
		result.Rows += len(unit.Variants)
	})
	if err != nil {
		return TranslationMemoryDownloadResult{}, err
	}
	return result, nil
}

func writeEmptyTMX(w io.Writer, sourceLanguage string) error {
	var language strings.Builder
	if err := xml.EscapeText(&language, []byte(sourceLanguage)); err != nil {
		return err
	}
	_, err := fmt.Fprintf(w, `%s<tmx version="1.4">
  <header creationtool="hyperlocalise" creationtoolversion="1" segtype="sentence" o-tmf="smartling" adminlang="en" srclang="%s" datatype="PlainText"></header>
  <body></body>
</tmx>
`, xml.Header, language.String())
	if err != nil {
		return fmt.Errorf("write smartling tm tmx: %w", err)
	}
	return nil
}
