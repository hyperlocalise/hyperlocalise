package runsvc

// Output flushing coordinates reading existing targets, merging staged values, and writing final content.

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

func markdownFlushTargetPath(path string) bool {
	ext := strings.ToLower(filepath.Ext(path))
	return ext == ".md" || ext == ".mdx"
}

func (s *Service) flushOutputForTargetWithMarkdownParityRetry(ctx context.Context, retry *markdownParityRetryInput, targetPath string, output stagedOutput, keep map[string]struct{}) ([]string, error) {
	warn, err := s.flushOutputForTarget(targetPath, output, keep)
	if err == nil {
		return warn, nil
	}
	var pe *translationfileparser.MarkdownASTParityError
	if retry == nil || !errors.As(err, &pe) || !markdownFlushTargetPath(targetPath) {
		return warn, err
	}
	if rerr := s.retryMarkdownASTParityScope(ctx, retry, targetPath, output, pe.Messages); rerr != nil {
		return nil, fmt.Errorf("markdown AST parity scope retry failed for %q: %w", targetPath, rerr)
	}
	return s.flushOutputForTarget(targetPath, output, keep)
}

type targetFlushError struct {
	TargetPath       string
	UnwrittenTargets []string
	Err              error
}

func (e *targetFlushError) Error() string {
	if e == nil || e.Err == nil {
		return "flush outputs: unknown target"
	}
	return e.Err.Error()
}

func (e *targetFlushError) Unwrap() error {
	if e == nil {
		return nil
	}
	return e.Err
}

func (s *Service) flushOutputs(ctx context.Context, retry *markdownParityRetryInput, staged map[string]stagedOutput, pruneTargets map[string]map[string]struct{}, pruneMetadata map[string]stagedOutput) ([]string, error) {
	grouped := groupedStagedOutputPaths(staged)
	targetPaths := make([]string, 0, len(grouped)+len(pruneTargets))
	for path := range grouped {
		targetPaths = append(targetPaths, path)
	}
	for path := range pruneTargets {
		targetPaths = append(targetPaths, path)
	}
	slices.Sort(targetPaths)
	targetPaths = slices.Compact(targetPaths)

	if ctx == nil {
		ctx = context.Background()
	}
	var warnings []string
	for i, targetPath := range targetPaths {
		outputs := grouped[targetPath]
		if len(outputs) == 0 {
			outputs = []stagedOutput{pruneMetadata[targetPath]}
		}
		for _, output := range outputs {
			targetWarnings, err := s.flushOutputForTargetWithMarkdownParityRetry(ctx, retry, targetPath, output, pruneTargets[targetPath])
			if err != nil {
				return nil, &targetFlushError{
					TargetPath:       targetPath,
					UnwrittenTargets: slices.Clone(targetPaths[i:]),
					Err:              err,
				}
			}
			warnings = append(warnings, targetWarnings...)
		}
	}
	return warnings, nil
}

func (s *Service) flushOutputForTarget(targetPath string, output stagedOutput, keep map[string]struct{}) ([]string, error) {
	if output.binaryOutput {
		if keep != nil {
			return nil, nil
		}
		if len(output.binary) == 0 {
			return nil, fmt.Errorf("flush outputs: image target %q has empty content", targetPath)
		}
		if err := s.writeProjectFile(targetPath, output.binary); err != nil {
			return nil, fmt.Errorf("flush outputs: write %q: %w", targetPath, err)
		}
		return nil, nil
	}

	values, loadWarnings, err := s.loadExistingTargetWithWarnings(targetPath, output.targetLocale)
	if err != nil {
		return nil, err
	}
	if ext := strings.ToLower(filepath.Ext(targetPath)); ext == ".xlf" || ext == ".xlif" || ext == ".xliff" {
		source, sourceErr := s.readProjectFile(output.sourcePath)
		if sourceErr != nil {
			return nil, fmt.Errorf("flush outputs: read XLIFF source %q: %w", output.sourcePath, sourceErr)
		}
		target, targetErr := s.readProjectFile(targetPath)
		if targetErr == nil {
			values, err = translationfileparser.XLIFFTargetEntriesForSource(source, target)
			if err != nil {
				return nil, fmt.Errorf("flush outputs: align XLIFF target %q: %w", targetPath, err)
			}
		} else if !os.IsNotExist(targetErr) {
			return nil, fmt.Errorf("flush outputs: read XLIFF target %q: %w", targetPath, targetErr)
		}
	}
	if strings.EqualFold(filepath.Ext(targetPath), ".xlsx") {
		values, err = s.loadExistingXLSXTarget(targetPath, output.sourceLocale, output.targetLocale, output.importSettings)
		if err != nil {
			return nil, err
		}
	}
	if isOfficeDocumentPath(targetPath) && output.importSettings != "" {
		values, err = s.loadExistingOfficeTarget(targetPath, output.importSettings)
		if err != nil {
			return nil, err
		}
	}
	stagedEntries := output.entries
	if strings.TrimSpace(output.srxSpec) != "" {
		joined, joinErr := s.joinStagedSRXOutput(output, values)
		if joinErr != nil {
			return nil, joinErr
		}
		stagedEntries = joined
	}
	if output.replaceCatalog {
		keep = catalogKeySet(stagedEntries)
	}
	if keep != nil {
		for key := range values {
			if _, ok := keep[key]; !ok {
				delete(values, key)
			}
		}
	}
	if keep == nil {
		maps.Copy(values, stagedEntries)
	} else {
		for key, value := range stagedEntries {
			if _, ok := keep[key]; ok {
				values[key] = value
			}
		}
	}

	content, render, err := s.marshalTargetFileWithFallbacks(targetPath, output.sourcePath, output.sourceLocale, output.targetLocale, output.importSettings, values, stagedEntries, keep)
	if err != nil {
		return nil, err
	}
	if err := s.writeProjectFile(targetPath, content); err != nil {
		return nil, fmt.Errorf("flush outputs: write %q: %w", targetPath, err)
	}
	s.results.recordFlush(targetPath, output.targetLocale, output.entries, render.fallbackKeys)
	return append(loadWarnings, render.warnings...), nil
}

func catalogKeySet(entries map[string]string) map[string]struct{} {
	keep := make(map[string]struct{}, len(entries))
	for key := range entries {
		keep[key] = struct{}{}
	}
	return keep
}

// loadExistingXLSXTarget reads the targetLocale translations an Excel target already holds,
// keyed as the source is read: through the mapping's import settings when it has them. A
// missing target holds none.
func (s *Service) loadExistingXLSXTarget(path, sourceLocale, targetLocale, importSettings string) (map[string]string, error) {
	target, err := s.readProjectFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return map[string]string{}, nil
		}
		return nil, fmt.Errorf("flush outputs: read Excel target %q: %w", path, err)
	}
	importOptions, err := s.loadImportOptions(importSettings)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: %w", err)
	}
	values, err := translationfileparser.ParseXLSXLocaleWithOptions(target, sourceLocale, targetLocale, importOptions.Excel)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: parse Excel target %q: %w", path, err)
	}
	return values, nil
}

func isOfficeDocumentPath(path string) bool {
	ext := strings.ToLower(filepath.Ext(path))
	return ext == ".docx" || ext == ".pptx"
}

// loadExistingOfficeTarget reads the translations a Word or PowerPoint target already holds
// through the mapping's import settings, so alternative texts translated by an earlier run are
// kept. A missing target holds none.
func (s *Service) loadExistingOfficeTarget(path, importSettings string) (map[string]string, error) {
	target, err := s.readProjectFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return map[string]string{}, nil
		}
		return nil, fmt.Errorf("flush outputs: read Office target %q: %w", path, err)
	}
	importOptions, err := s.loadImportOptions(importSettings)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: %w", err)
	}
	values, _, err := s.newParser().ParseSourceWithImportOptions(path, target, "", importOptions)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: parse Office target %q: %w", path, err)
	}
	return values, nil
}

// loadExistingOutputTarget is loadExistingTargetWithWarnings, reading an Excel, Word, or
// PowerPoint target through the mapping's import settings.
func (s *Service) loadExistingOutputTarget(path, sourceLocale, targetLocale, importSettings string) (map[string]string, error) {
	if strings.EqualFold(filepath.Ext(path), ".xlsx") {
		return s.loadExistingXLSXTarget(path, sourceLocale, targetLocale, importSettings)
	}
	if isOfficeDocumentPath(path) && importSettings != "" {
		return s.loadExistingOfficeTarget(path, importSettings)
	}
	entries, _, err := s.loadExistingTargetWithWarnings(path, targetLocale)
	return entries, err
}

func (s *Service) loadExistingTarget(path string) (map[string]string, error) {
	entries, _, err := s.loadExistingTargetWithWarnings(path, "")
	return entries, err
}

func (s *Service) loadExistingTargetWithWarnings(path, targetLocale string) (map[string]string, []string, error) {
	content, err := s.readProjectFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return map[string]string{}, nil, nil
		}
		return nil, nil, fmt.Errorf("flush outputs: read target file %q: %w", path, err)
	}
	entries, err := parseExistingTargetEntries(path, content, targetLocale, s.newParser())
	if err != nil {
		if ext := strings.ToLower(filepath.Ext(path)); ext == ".json" || ext == ".jsonc" {
			// JSON targets may include non-translatable metadata fields (numbers, bools, arrays).
			// Recover string entries instead of failing the whole run.
			recovered, recoverErr := translationfileparser.ParseJSONEntriesLenient(path, content)
			if recoverErr == nil {
				return recovered, nil, nil
			}
			// If JSON is malformed, continue with source-template fallback during marshal.
			return map[string]string{}, []string{
				fmt.Sprintf("json target %q is malformed; existing translated values could not be loaded and source-template fallback will be used", path),
			}, nil
		}
		return nil, nil, fmt.Errorf("flush outputs: parse target file %q: %w", path, err)
	}
	return entries, nil, nil
}

func (s *Service) joinStagedSRXOutput(output stagedOutput, existing map[string]string) (map[string]string, error) {
	doc, _, err := s.compileSRX(output.srxSpec)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: compile srx %q: %w", output.srxSpec, err)
	}
	sourceEntries, parserMode, err := s.loadSourceEntriesForJoin(output.sourcePath, output.sourceLocale)
	if err != nil {
		return nil, err
	}
	if mode := strings.TrimSpace(output.parserMode); mode != "" {
		parserMode = mode
	}
	return joinSRXStagedEntries(doc, output.sourcePath, parserMode, output.sourceLocale, output.targetLocale, sourceEntries, output.entries, existing, s.markdownPlaceholderLiterals(output.sourcePath)), nil
}

func (s *Service) loadSourceEntriesForJoin(sourcePath, sourceLocale string) (map[string]string, string, error) {
	content, err := s.readProjectFile(sourcePath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, "", fmt.Errorf("flush outputs: source file %q does not exist", sourcePath)
		}
		return nil, "", fmt.Errorf("flush outputs: read source file %q: %w", sourcePath, err)
	}
	parser := s.newParser()
	entries, _, parseErr := parser.ParseSource(sourcePath, content, sourceLocale)
	if parseErr != nil {
		return nil, "", fmt.Errorf("flush outputs: parse source file %q: %w", sourcePath, parseErr)
	}
	return entries, parserModeForSource(sourcePath, content), nil
}

func parseExistingTargetEntries(path string, content []byte, targetLocale string, parser *translationfileparser.Strategy) (map[string]string, error) {
	if strings.EqualFold(filepath.Ext(path), ".csv") {
		return parseCSVForTargetLocale(content, targetLocale)
	}
	if strings.EqualFold(filepath.Ext(path), ".tsv") {
		return translationfileparser.ParseTSVLocale(content, targetLocale)
	}
	return parser.Parse(path, content)
}
