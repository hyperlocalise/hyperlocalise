package runsvc

// Output marshalling selects per-format writers and fallback templates.

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

func (s *Service) marshalTargetFile(path, sourcePath, sourceLocale, targetLocale string, values map[string]string, stagedEntries map[string]string, pruneKeys map[string]struct{}) ([]byte, []string, error) {
	content, render, err := s.marshalTargetFileWithFallbacks(path, sourcePath, sourceLocale, targetLocale, "", values, stagedEntries, pruneKeys)
	return content, render.warnings, err
}

// targetRender is what writing a target reported besides its content: warnings, and the keys
// the renderer wrote the source for in place of their translation.
type targetRender struct {
	warnings     []string
	fallbackKeys []string
}

func warningsOnly(content []byte, warnings []string, err error) ([]byte, targetRender, error) {
	return content, targetRender{warnings: warnings}, err
}

// importSettings is the mapping's import filter file, which says how a workbook's rows are
// keyed and which column receives targetLocale.
func (s *Service) marshalTargetFileWithFallbacks(path, sourcePath, sourceLocale, targetLocale, importSettings string, values map[string]string, stagedEntries map[string]string, pruneKeys map[string]struct{}) ([]byte, targetRender, error) {
	ext := strings.ToLower(filepath.Ext(path))
	if isJSTSLocaleModuleExt(ext) {
		return s.marshalTemplateBasedTargetWithFallbacks(ext, path, sourcePath, sourceLocale, targetLocale, values, stagedEntries)
	}
	switch ext {
	case ".xlf", ".xlif", ".xliff", ".po", ".pot", ".md", ".mdx", ".markdown", ".mdown", ".mkdn", ".mdwn", ".mkd", ".adoc", ".asciidoc", ".asc", ".txt", ".strings", ".stringsdict", ".xcstrings", ".csv", ".tsv", ".toml", ".arb", ".ftl", ".html", ".htm", ".liquid", ".php", ".xml", ".resx", ".resw", ".properties", ".ini", ".srt", ".vtt", ".sbv", ".svg":
		return s.marshalTemplateBasedTargetWithFallbacks(ext, path, sourcePath, sourceLocale, targetLocale, values, stagedEntries)
	case ".json", ".jsonc":
		content, err := s.marshalJSONTargetWithFallback(path, sourcePath, values, pruneKeys)
		return content, targetRender{}, err
	case ".yaml", ".yml":
		content, err := s.marshalYAMLTargetWithFallback(path, sourcePath, values, pruneKeys)
		return content, targetRender{}, err
	case ".lottie":
		content, err := s.marshalDotLottieTarget(path, sourcePath, values)
		return content, targetRender{}, err
	case ".xlsx":
		content, err := s.marshalXLSXTarget(path, sourcePath, sourceLocale, targetLocale, importSettings, values)
		return content, targetRender{}, err
	case ".docx":
		content, err := s.marshalOfficeTarget(path, sourcePath, values, func(template []byte, values map[string]string) ([]byte, error) {
			return translationfileparser.MarshalDOCXForLocale(template, values, targetLocale)
		})
		return content, targetRender{}, err
	case ".pptx":
		content, err := s.marshalOfficeTarget(path, sourcePath, values, func(template []byte, values map[string]string) ([]byte, error) {
			return translationfileparser.MarshalPPTXForLocale(template, values, targetLocale)
		})
		return content, targetRender{}, err
	case ".pdf":
		return warningsOnly(s.marshalPDFTarget(path, sourcePath, values))
	default:
		return nil, targetRender{}, fmt.Errorf("flush outputs: unsupported target file extension %q for %q", ext, path)
	}
}

func isMarkdownFileExt(ext string) bool {
	switch ext {
	case ".md", ".mdx", ".markdown", ".mdown", ".mkdn", ".mdwn", ".mkd":
		return true
	default:
		return false
	}
}

func isAsciiDocFileExt(ext string) bool {
	switch ext {
	case ".adoc", ".asciidoc", ".asc":
		return true
	default:
		return false
	}
}

func isHTMLFileExt(ext string) bool {
	return ext == ".html" || ext == ".htm"
}

func isPlainTextFileExt(ext string) bool {
	return ext == ".txt"
}

func (s *Service) marshalTemplateBasedTarget(ext, path, sourcePath, sourceLocale, targetLocale string, values map[string]string, stagedEntries map[string]string) ([]byte, []string, error) {
	content, render, err := s.marshalTemplateBasedTargetWithFallbacks(ext, path, sourcePath, sourceLocale, targetLocale, values, stagedEntries)
	return content, render.warnings, err
}

func (s *Service) marshalTemplateBasedTargetWithFallbacks(ext, path, sourcePath, sourceLocale, targetLocale string, values map[string]string, stagedEntries map[string]string) ([]byte, targetRender, error) {
	if isMarkdownFileExt(ext) {
		return s.marshalMarkdownTargetWithFallbacks(path, sourcePath, stagedEntries)
	}
	if isAsciiDocFileExt(ext) {
		return s.marshalAsciiDocTargetWithFallbacks(path, sourcePath, stagedEntries)
	}
	if isPlainTextFileExt(ext) {
		return warningsOnly(s.marshalPlainTextTarget(path, sourcePath, stagedEntries))
	}
	if isHTMLFileExt(ext) {
		return s.marshalHTMLTargetWithFallbacks(path, sourcePath, targetLocale, stagedEntries)
	}
	if ext == ".liquid" {
		return s.marshalLiquidTargetWithFallbacks(path, sourcePath, stagedEntries)
	}
	if ext == ".xlf" || ext == ".xlif" || ext == ".xliff" || ext == ".po" || ext == ".pot" || ext == ".strings" || ext == ".stringsdict" || ext == ".xcstrings" || ext == ".arb" || ext == ".ftl" || ext == ".php" || ext == ".xml" || ext == ".resx" || ext == ".resw" || ext == ".properties" || ext == ".ini" || ext == ".toml" || ext == ".srt" || ext == ".vtt" || ext == ".sbv" || ext == ".svg" || isJSTSLocaleModuleExt(ext) {
		content, err := s.marshalSourceTemplateTarget(ext, path, sourcePath, sourceLocale, targetLocale, values, stagedEntries)
		return content, targetRender{}, err
	}

	template, err := s.loadTemplateFallback(path, sourcePath)
	if err != nil {
		return nil, targetRender{}, err
	}

	switch ext {
	case ".csv":
		content, err := marshalCSVTarget(template, values, targetLocale)
		if err != nil {
			return nil, targetRender{}, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, targetRender{}, nil
	case ".tsv":
		content, err := marshalTSVTarget(template, values, targetLocale)
		if err != nil {
			return nil, targetRender{}, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, targetRender{}, nil
	default:
		return nil, targetRender{}, fmt.Errorf("flush outputs: unsupported target file extension %q for %q", ext, path)
	}
}

func (s *Service) marshalSourceTemplateTarget(ext, path, sourcePath, sourceLocale, targetLocale string, values, stagedEntries map[string]string) ([]byte, error) {
	sourceTemplate, err := s.readProjectFile(sourcePath)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, err)
	}

	template := sourceTemplate
	targetTemplate, err := s.readProjectFile(path)
	if err == nil {
		var (
			targetEntries map[string]string
			parseErr      error
		)
		if ext == ".xcstrings" {
			targetEntries, parseErr = translationfileparser.ParseXCStringsLocale(targetTemplate, targetLocale)
		} else {
			targetEntries, parseErr = s.newParser().Parse(path, targetTemplate)
		}
		if parseErr == nil {
			// For ARB and xcstrings files we always prefer the target template when it
			// parses cleanly, so locale-specific metadata, translator-added comments,
			// and existing translations for other keys are preserved even when the key
			// sets differ. MarshalARB/MarshalXCStrings handle new and removed keys.
			// Subtitle keys are sequential, so equal cue counts are not enough: reuse
			// the target only when cue identifiers and timings still match the source.
			switch {
			case ext == ".arb" || ext == ".xcstrings":
				template = targetTemplate
			case ext == ".srt":
				if translationfileparser.SubtitleCueStructureEqual(sourceTemplate, targetTemplate, translationfileparser.SubtitleSRT) {
					template = targetTemplate
				}
			case ext == ".vtt":
				if translationfileparser.SubtitleCueStructureEqual(sourceTemplate, targetTemplate, translationfileparser.SubtitleVTT) {
					template = targetTemplate
				}
			case ext == ".sbv":
				if translationfileparser.SubtitleCueStructureEqual(sourceTemplate, targetTemplate, translationfileparser.SubtitleSBV) {
					template = targetTemplate
				}
			case ext == ".xlf" || ext == ".xlif" || ext == ".xliff":
				if hasExactKeySet(targetEntries, values) && translationfileparser.XLIFFSourceStructureEqual(sourceTemplate, targetTemplate) {
					template = targetTemplate
				}
			case hasExactKeySet(targetEntries, values):
				template = targetTemplate
			}
		}
	}

	switch ext {
	case ".xlf", ".xlif", ".xliff":
		content, err := translationfileparser.MarshalXLIFF(template, values, sourceLocale, targetLocale)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".po", ".pot":
		content, err := translationfileparser.MarshalPOFileForLocale(template, values, targetLocale)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".strings":
		content, err := translationfileparser.MarshalAppleStrings(template, values)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".stringsdict":
		content, err := translationfileparser.MarshalAppleStringsdict(template, values)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".xcstrings":
		content, err := translationfileparser.MarshalXCStrings(template, sourceTemplate, values, sourceLocale, targetLocale)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".arb":
		content, err := translationfileparser.MarshalARB(template, sourceTemplate, values, targetLocale)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".php":
		content, err := translationfileparser.MarshalPHPArrayLocale(template, values)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".ftl":
		content, err := translationfileparser.MarshalFluent(template, values)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".xml":
		if translationfileparser.IsAndroidStringResourcePath(sourcePath) {
			content, err := translationfileparser.MarshalAndroidXMLResources(template, values)
			if err != nil {
				return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
			}
			return content, nil
		}
		content, err := translationfileparser.MarshalGenericXMLWithTargetLocale(template, values, sourceLocale, targetLocale)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".resx", ".resw":
		content, err := translationfileparser.MarshalGenericXMLWithTargetLocale(template, values, sourceLocale, targetLocale)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".properties":
		content, err := translationfileparser.MarshalJavaProperties(template, values)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".ini":
		content, err := translationfileparser.MarshalINI(template, values)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".srt":
		content, err := translationfileparser.MarshalSubtitles(template, values, translationfileparser.SubtitleSRT)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".vtt":
		content, err := translationfileparser.MarshalSubtitles(template, values, translationfileparser.SubtitleVTT)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".sbv":
		content, err := translationfileparser.MarshalSubtitles(template, values, translationfileparser.SubtitleSBV)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".toml":
		content, err := translationfileparser.MarshalTOML(template, values)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	case ".svg":
		content, err := translationfileparser.MarshalSVG(template, values)
		if err != nil {
			return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
		}
		return content, nil
	default:
		if ext == ".ts" && translationfileparser.LooksLikeQtLinguistTS(template) {
			content, err := translationfileparser.MarshalQtLinguistStaged(template, values, stagedEntries, sourceLocale, targetLocale)
			if err != nil {
				return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
			}
			return content, nil
		}
		if isJSTSLocaleModuleExt(ext) {
			content, err := translationfileparser.MarshalJSTSLocaleModule(template, values)
			if err != nil {
				return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
			}
			return content, nil
		}
		return nil, fmt.Errorf("flush outputs: unsupported target file extension %q for %q", ext, path)
	}
}

// dotLottie targets are localized copies of the source archive, so they are always
// rebuilt from the source to carry over animation and asset changes.
func (s *Service) marshalDotLottieTarget(path, sourcePath string, values map[string]string) ([]byte, error) {
	sourceTemplate, err := s.readProjectFile(sourcePath)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, err)
	}
	content, err := translationfileparser.MarshalDotLottie(sourceTemplate, values)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
	}
	return content, nil
}

// Excel targets are always written into a copy of the source workbook so new
// rows, sheets, and formatting carry over. When the target path is the source
// path, that copy already holds the other locales' columns.
func (s *Service) marshalXLSXTarget(path, sourcePath, sourceLocale, targetLocale, importSettings string, values map[string]string) ([]byte, error) {
	sourceTemplate, err := s.readProjectFile(sourcePath)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, err)
	}
	importOptions, err := s.loadImportOptions(importSettings)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: %w", err)
	}
	content, err := translationfileparser.MarshalXLSXWithOptions(sourceTemplate, values, sourceLocale, targetLocale, importOptions.Excel)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
	}
	return content, nil
}

// Word and PowerPoint targets are written into a copy of the source package,
// because paragraph keys address the source's structure.
func (s *Service) marshalOfficeTarget(path, sourcePath string, values map[string]string, marshal func([]byte, map[string]string) ([]byte, error)) ([]byte, error) {
	sourceTemplate, err := s.readProjectFile(sourcePath)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, err)
	}
	content, err := marshal(sourceTemplate, values)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
	}
	return content, nil
}

func (s *Service) marshalPDFTarget(path, sourcePath string, values map[string]string) ([]byte, []string, error) {
	sourceTemplate, err := s.readProjectFile(sourcePath)
	if err != nil {
		return nil, nil, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, err)
	}
	content, overflow, err := translationfileparser.MarshalPDF(sourceTemplate, values)
	if err != nil {
		return nil, nil, fmt.Errorf("flush outputs: marshal %q: %w", path, err)
	}
	var warnings []string
	if len(overflow) > 0 {
		warnings = []string{fmt.Sprintf("pdf text overflow for %d blocks in %q (keys: %s)", len(overflow), path, strings.Join(overflow, ", "))}
	}
	return content, warnings, nil
}

func isJSTSLocaleModuleExt(ext string) bool {
	return slices.Contains(translationfileparser.JSTSLocaleModuleExts, ext)
}

func hasExactKeySet(a, b map[string]string) bool {
	if len(a) != len(b) {
		return false
	}
	for key := range a {
		if _, ok := b[key]; !ok {
			return false
		}
	}
	return true
}

// marshalMarkdownTargetHook is set by tests to stub marshalling (e.g. parity retry exhaustion).
var marshalMarkdownTargetHook func(path, sourcePath string, stagedEntries map[string]string) ([]byte, []string, error)

func (s *Service) marshalMarkdownTarget(path, sourcePath string, stagedEntries map[string]string) ([]byte, []string, error) {
	content, render, err := s.marshalMarkdownTargetWithFallbacks(path, sourcePath, stagedEntries)
	return content, render.warnings, err
}

func (s *Service) marshalMarkdownTargetWithFallbacks(path, sourcePath string, stagedEntries map[string]string) ([]byte, targetRender, error) {
	if marshalMarkdownTargetHook != nil {
		return warningsOnly(marshalMarkdownTargetHook(path, sourcePath, stagedEntries))
	}
	mdx := strings.EqualFold(filepath.Ext(sourcePath), ".mdx")
	sourceTemplate, err := s.readProjectFile(sourcePath)
	if err != nil {
		return nil, targetRender{}, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, err)
	}

	var content []byte
	var diags translationfileparser.MarkdownRenderDiagnostics
	targetTemplate, err := s.readProjectFile(path)
	switch {
	case err == nil:
		content, diags = translationfileparser.MarshalMarkdownWithTargetFallbackDiagnostics(sourceTemplate, targetTemplate, stagedEntries, mdx)
	case os.IsNotExist(err):
		content, diags = translationfileparser.MarshalMarkdownWithDiagnostics(sourceTemplate, stagedEntries, mdx)
	default:
		return nil, targetRender{}, fmt.Errorf("flush outputs: read target file %q: %w", path, err)
	}
	if astErr := markdownASTParityFlushError(path, sourceTemplate, content, sourcePath); astErr != nil {
		return nil, targetRender{}, astErr
	}
	return content, targetRender{warnings: markdownRenderWarnings(path, diags), fallbackKeys: diags.SourceFallbackKeys}, nil
}

func markdownASTParityFlushError(targetPath string, sourceTemplate, marshaledContent []byte, sourcePath string) error {
	if err := translationfileparser.ValidateMarkdownMarshaledASTParity(sourceTemplate, marshaledContent, sourcePath, targetPath); err != nil {
		return fmt.Errorf("flush outputs: markdown AST parity mismatch for %q: %w", targetPath, err)
	}
	return nil
}

func (s *Service) marshalAsciiDocTargetWithFallbacks(path, sourcePath string, stagedEntries map[string]string) ([]byte, targetRender, error) {
	sourceTemplate, err := s.readProjectFile(sourcePath)
	if err != nil {
		return nil, targetRender{}, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, err)
	}

	targetTemplate, err := s.readProjectFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			content, diags := translationfileparser.MarshalAsciiDocWithDiagnostics(sourceTemplate, stagedEntries)
			return content, targetRender{warnings: asciiDocRenderWarnings(path, diags), fallbackKeys: diags.SourceFallbackKeys}, nil
		}
		return nil, targetRender{}, fmt.Errorf("flush outputs: read target file %q: %w", path, err)
	}

	content, diags := translationfileparser.MarshalAsciiDocWithTargetFallbackDiagnostics(sourceTemplate, targetTemplate, stagedEntries)
	return content, targetRender{warnings: asciiDocRenderWarnings(path, diags), fallbackKeys: diags.SourceFallbackKeys}, nil
}

func (s *Service) marshalPlainTextTarget(path, sourcePath string, stagedEntries map[string]string) ([]byte, []string, error) {
	sourceTemplate, err := s.readProjectFile(sourcePath)
	if err != nil {
		return nil, nil, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, err)
	}

	targetTemplate, err := s.readProjectFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return translationfileparser.MarshalPlainText(sourceTemplate, stagedEntries), nil, nil
		}
		return nil, nil, fmt.Errorf("flush outputs: read target file %q: %w", path, err)
	}

	aligned := translationfileparser.AlignPlainTextTargetToSource(sourceTemplate, targetTemplate)
	for key, text := range stagedEntries {
		aligned[key] = text
	}
	return translationfileparser.MarshalPlainText(sourceTemplate, aligned), nil, nil
}

func asciiDocRenderWarnings(path string, diags translationfileparser.AsciiDocRenderDiagnostics) []string {
	if len(diags.SourceFallbackKeys) == 0 {
		return nil
	}
	keys := slices.Clone(diags.SourceFallbackKeys)
	slices.Sort(keys)
	keys = slices.Compact(keys)
	if len(keys) > 3 {
		return []string{fmt.Sprintf("asciidoc render fell back to source for %d segments in %q due to unrecoverable placeholder corruption (first keys: %s)", len(keys), path, strings.Join(keys[:3], ", "))}
	}
	return []string{fmt.Sprintf("asciidoc render fell back to source for %d segments in %q due to unrecoverable placeholder corruption (keys: %s)", len(keys), path, strings.Join(keys, ", "))}
}

// The page is written from the source template, so its <html> says the target language.
func (s *Service) marshalHTMLTargetWithFallbacks(path, sourcePath, targetLocale string, stagedEntries map[string]string) ([]byte, targetRender, error) {
	sourceTemplate, err := s.readProjectFile(sourcePath)
	if err != nil {
		return nil, targetRender{}, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, err)
	}

	targetTemplate, err := s.readProjectFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			content, diags := translationfileparser.MarshalHTML(sourceTemplate, stagedEntries)
			content = translationfileparser.SetHTMLDocumentLanguage(content, targetLocale)
			return content, targetRender{warnings: htmlRenderWarnings(path, diags), fallbackKeys: diags.SourceFallbackKeys}, nil
		}
		return nil, targetRender{}, fmt.Errorf("flush outputs: read target file %q: %w", path, err)
	}

	content, diags := translationfileparser.MarshalHTMLWithTargetFallback(sourceTemplate, targetTemplate, stagedEntries)
	content = translationfileparser.SetHTMLDocumentLanguage(content, targetLocale)
	return content, targetRender{warnings: htmlRenderWarnings(path, diags), fallbackKeys: diags.SourceFallbackKeys}, nil
}

func (s *Service) marshalLiquidTargetWithFallbacks(path, sourcePath string, stagedEntries map[string]string) ([]byte, targetRender, error) {
	sourceTemplate, err := s.readProjectFile(sourcePath)
	if err != nil {
		return nil, targetRender{}, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, err)
	}

	targetTemplate, err := s.readProjectFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			content, diags := translationfileparser.MarshalLiquid(sourceTemplate, stagedEntries)
			return content, targetRender{warnings: liquidRenderWarnings(path, diags), fallbackKeys: diags.SourceFallbackKeys}, nil
		}
		return nil, targetRender{}, fmt.Errorf("flush outputs: read target file %q: %w", path, err)
	}

	content, diags := translationfileparser.MarshalLiquidWithTargetFallback(sourceTemplate, targetTemplate, stagedEntries)
	return content, targetRender{warnings: liquidRenderWarnings(path, diags), fallbackKeys: diags.SourceFallbackKeys}, nil
}

func htmlRenderWarnings(path string, diags translationfileparser.HTMLRenderDiagnostics) []string {
	if len(diags.SourceFallbackKeys) == 0 {
		return nil
	}
	keys := slices.Clone(diags.SourceFallbackKeys)
	slices.Sort(keys)
	// Compact is a defensive guard: each key should appear at most once because
	// every htmlPart has a unique key. If that invariant ever breaks, Compact
	// ensures len(keys) reflects unique keys, not total fallback occurrences.
	keys = slices.Compact(keys)
	if len(keys) > 3 {
		return []string{fmt.Sprintf("html render fell back to source for %d segments in %q (first keys: %s)", len(keys), path, strings.Join(keys[:3], ", "))}
	}
	return []string{fmt.Sprintf("html render fell back to source for %d segments in %q (keys: %s)", len(keys), path, strings.Join(keys, ", "))}
}

func liquidRenderWarnings(path string, diags translationfileparser.LiquidRenderDiagnostics) []string {
	if len(diags.SourceFallbackKeys) == 0 {
		return nil
	}
	keys := slices.Clone(diags.SourceFallbackKeys)
	slices.Sort(keys)
	keys = slices.Compact(keys)
	if len(keys) > 3 {
		return []string{fmt.Sprintf("liquid render fell back to source for %d segments in %q due to unrecoverable placeholder corruption (first keys: %s)", len(keys), path, strings.Join(keys[:3], ", "))}
	}
	return []string{fmt.Sprintf("liquid render fell back to source for %d segments in %q due to unrecoverable placeholder corruption (keys: %s)", len(keys), path, strings.Join(keys, ", "))}
}

func markdownRenderWarnings(path string, diags translationfileparser.MarkdownRenderDiagnostics) []string {
	if len(diags.SourceFallbackKeys) == 0 {
		return nil
	}
	keys := slices.Clone(diags.SourceFallbackKeys)
	slices.Sort(keys)
	keys = slices.Compact(keys)
	if len(keys) > 3 {
		return []string{fmt.Sprintf("markdown render fell back to source for %d segments in %q due to unrecoverable placeholder corruption (first keys: %s)", len(keys), path, strings.Join(keys[:3], ", "))}
	}
	return []string{fmt.Sprintf("markdown render fell back to source for %d segments in %q due to unrecoverable placeholder corruption (keys: %s)", len(keys), path, strings.Join(keys, ", "))}
}

func (s *Service) loadTemplateFallback(targetPath, sourcePath string) ([]byte, error) {
	content, err := s.readProjectFile(targetPath)
	if err == nil {
		return content, nil
	}
	if !os.IsNotExist(err) {
		return nil, fmt.Errorf("flush outputs: read target file %q: %w", targetPath, err)
	}
	template, srcErr := s.readProjectFile(sourcePath)
	if srcErr != nil {
		return nil, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, srcErr)
	}
	return template, nil
}
