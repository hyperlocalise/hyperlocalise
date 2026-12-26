package cmd

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"

	"charm.land/lipgloss/v2"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/cliotel"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/pathresolver"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/runsvc"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/progressui"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/htmltagparity"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/icuparser"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qavalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
	"github.com/mattn/go-isatty"
	"github.com/spf13/cobra"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/trace"
	"golang.org/x/sync/errgroup"
)

var runCheckFixSvc = runsvc.Run

// checkFixProgressMode controls progress UI during check --fix (tests may set to ModeOn to assert wiring).
var checkFixProgressMode = progressui.ModeAuto

const (
	checkNotLocalized      = "not_localized"
	checkSameAsSource      = "same_as_source"
	checkOrphanedKey       = "orphaned_key"
	checkMissingTargetFile = "missing_target_file"
	checkPlaceholder       = "placeholder_mismatch"
	checkHTMLTag           = "html_tag_mismatch"
	checkICUShape          = "icu_shape_mismatch"
	checkUnreachablePlural = "unreachable_plural_case"
	checkMarkdownAST       = "markdown_ast_mismatch"
	checkWhitespaceOnly    = "whitespace_only"
	checkEscapedChar       = "escaped_char_mismatch"
	checkSeverityError     = "error"
	checkSeverityWarning   = "warning"
)

var (
	errCheckFindings = errors.New("check found issues")
	allCheckTypes    = []string{
		checkNotLocalized,
		checkSameAsSource,
		checkOrphanedKey,
		checkMissingTargetFile,
		checkPlaceholder,
		checkHTMLTag,
		checkICUShape,
		checkUnreachablePlural,
		checkMarkdownAST,
		checkWhitespaceOnly,
		checkEscapedChar,
	}
)

type checkOptions struct {
	configPath        string
	locales           []string
	group             string
	bucket            string
	file              string
	key               string
	prefixID          bool
	ignoreDuplicateID bool
	diffStdin         bool
	diffContent       []byte
	checks            []string
	excludeChecks     []string
	format            string
	outputFile        string
	jsonReport        string
	noFail            bool
	fix               bool
	fixDryRun         bool
	workers           int
	quiet             bool
	dictionaryDir     string
	qaPolicyFile      string
	ai                bool
	aiProvider        string
	aiModel           string
	aiChecks          []string
}

type checkFinding struct {
	Type           string `json:"type"`
	Severity       string `json:"severity"`
	Bucket         string `json:"bucket"`
	Locale         string `json:"locale,omitempty"`
	SourceFile     string `json:"sourceFile"`
	TargetFile     string `json:"targetFile,omitempty"`
	Key            string `json:"key,omitempty"`
	Message        string `json:"message,omitempty"`
	AnnotationFile string `json:"annotationFile,omitempty"`
	AnnotationLine int    `json:"annotationLine,omitempty"`
	// Probability is set on AI findings: P(true) for a Yes/No check, or the
	// model's confidence in the quality level.
	Probability *float64 `json:"probability,omitempty"`
	// Score is the 0-1 quality score on ai_quality findings.
	Score *float64 `json:"score,omitempty"`
}

type checkSummary struct {
	Total      int            `json:"total"`
	ByCheck    map[string]int `json:"byCheck"`
	BySeverity map[string]int `json:"bySeverity"`
	ByBucket   map[string]int `json:"byBucket"`
	ByLocale   map[string]int `json:"byLocale"`
}

type checkReport struct {
	Checks   []string       `json:"checks"`
	Findings []checkFinding `json:"findings"`
	Summary  checkSummary   `json:"summary"`
	// AI reports the decision calls made by --ai.
	AI *checkAISummary `json:"ai,omitempty"`

	// sourceEntryKeysByPacked maps source file path -> packed key -> original source key.
	// Populated when --prefix-id is active so --fix can look up entries in prefixed source files.
	sourceEntryKeysByPacked map[string]map[string]string
}

type checkTargetDescriptor struct {
	locale     string
	targetPath string
}

type checkSourceDescriptor struct {
	bucketName string
	sourcePath string
	targets    []checkTargetDescriptor
}

type checkConfigIndex struct {
	sources        []checkSourceDescriptor
	sourceByPath   map[string]checkSourceDescriptor
	targetToSource map[string]checkTargetLookup
	sourceLocale   string
}

type checkTargetLookup struct {
	sourcePath string
	locale     string
}

type checkSourceScope struct {
	keys         map[string]struct{}
	locales      map[string]struct{}
	sourceInDiff bool
}

type checkSelection struct {
	bySource   map[string]checkSourceScope
	globalKeys map[string]struct{}
	diffMode   bool
}

type diffChangedFile struct {
	path string
	keys map[string]struct{}
}

func defaultCheckOptions() checkOptions {
	return checkOptions{format: "stylish"}
}

func newCheckCmd() *cobra.Command {
	return newCheckLikeCmd("check", "check localized files for integrity issues", false)
}

func newFixCmd() *cobra.Command {
	return newCheckLikeCmd("fix", "fix localized file integrity issues", true)
}

func newCheckLikeCmd(use, short string, fixDefault bool) *cobra.Command {
	o := defaultCheckOptions()
	o.fix = fixDefault

	cmd := &cobra.Command{
		Use:          use,
		Short:        short,
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			baseCtx := cmd.Context()
			if baseCtx == nil {
				baseCtx = context.Background()
			}
			tr := otel.Tracer(cliotel.InstrumentationName)
			ctx, span := tr.Start(baseCtx, cliotel.CommandSpanName(cmd))
			defer span.End()

			formatLower := strings.ToLower(o.format)
			span.SetAttributes(
				attribute.Bool("cli.check.fix", o.fix),
				attribute.Bool("cli.check.fix_dry_run", o.fixDryRun),
				attribute.Bool("cli.check.no_fail", o.noFail),
				attribute.Bool("cli.check.quiet", o.quiet),
				attribute.String("cli.check.format", checkFormatTelemetryValue(formatLower)),
				attribute.Bool("cli.check.ai", o.ai),
			)
			if o.fix {
				span.SetAttributes(attribute.Int("cli.workers", o.workers))
			}
			if o.diffStdin {
				diffContent, err := io.ReadAll(cmd.InOrStdin())
				if err != nil {
					span.SetStatus(codes.Error, "read_diff_stdin")
					return fmt.Errorf("read diff from stdin: %w", err)
				}
				o.diffContent = diffContent
				span.SetAttributes(attribute.Bool("cli.check.diff_stdin", true))
			}

			report, err := runCheck(ctx, o)
			if err != nil {
				span.SetStatus(codes.Error, "check_run")
				return err
			}

			display := applyCheckQuiet(report, o.quiet)

			format := formatLower
			stdout := cmd.OutOrStdout()
			switch {
			case o.outputFile == "":
				if err := writeCheckReport(stdout, display, format); err != nil {
					span.SetStatus(codes.Error, "write_check_output")
					return fmt.Errorf("write check output: %w", err)
				}
			case format == "stylish":
				// Stylish uses *os.File for TTY color detection; MultiWriter would strip stdout color.
				if err := writeCheckReport(stdout, display, format); err != nil {
					span.SetStatus(codes.Error, "write_check_output")
					return fmt.Errorf("write check output: %w", err)
				}
				var buf bytes.Buffer
				if err := writeCheckReport(&buf, display, format); err != nil {
					span.SetStatus(codes.Error, "write_check_output")
					return err
				}
				if err := os.WriteFile(o.outputFile, buf.Bytes(), 0o600); err != nil {
					span.SetStatus(codes.Error, "write_output_file")
					return fmt.Errorf("write output file %q: %w", o.outputFile, err)
				}
			default:
				var buf bytes.Buffer
				if err := writeCheckReport(io.MultiWriter(stdout, &buf), display, format); err != nil {
					span.SetStatus(codes.Error, "write_check_output")
					return fmt.Errorf("write check output: %w", err)
				}
				if err := os.WriteFile(o.outputFile, buf.Bytes(), 0o600); err != nil {
					span.SetStatus(codes.Error, "write_output_file")
					return fmt.Errorf("write output file %q: %w", o.outputFile, err)
				}
			}
			if o.jsonReport != "" {
				if err := writeCheckJSONReportFile(o.jsonReport, display); err != nil {
					span.SetStatus(codes.Error, "write_json_report")
					return err
				}
			}
			if !o.fix {
				applyCheckSpanSummary(span, display.Summary)
				if display.Summary.Total > 0 && !o.noFail {
					span.SetStatus(codes.Error, "check_findings")
					return errCheckFindings
				}
				return nil
			}

			after, err := executeCheckFix(cmd, ctx, o, report)
			if err != nil {
				span.SetStatus(codes.Error, "check_fix")
				return err
			}
			exitReport := display
			if after != nil {
				exitReport = applyCheckQuiet(*after, o.quiet)
			}
			applyCheckSpanSummary(span, exitReport.Summary)
			if o.fix && after != nil {
				span.SetAttributes(attribute.Bool("check.fix_second_pass", true))
			}
			if exitReport.Summary.Total > 0 && !o.noFail {
				span.SetStatus(codes.Error, "check_findings")
				return errCheckFindings
			}
			return nil
		},
	}

	cmd.Flags().StringVar(&o.configPath, "config", "", "path to i18n config")
	cmd.Flags().StringSliceVar(&o.locales, "locale", nil, "target locale(s) to check")
	cmd.Flags().StringVar(&o.group, "group", "", "filter by group name")
	cmd.Flags().StringVar(&o.bucket, "bucket", "", "filter by bucket name")
	cmd.Flags().StringVar(&o.file, "file", "", "filter by source file path")
	cmd.Flags().StringVar(&o.key, "key", "", "filter by translation key")
	cmd.Flags().BoolVar(&o.prefixID, "prefix-id", false, "strip extract --prefix-id filename prefixes from source keys before comparing with targets (same rules as pack --prefix-id)")
	cmd.Flags().BoolVar(&o.ignoreDuplicateID, "ignore-duplicate-id", false, "ignore duplicate packed ids and keep the first value (same rules as pack --ignore-duplicate-id)")
	cmd.Flags().BoolVar(&o.diffStdin, "diff-stdin", false, "read a unified diff from stdin and validate changed keys only for supported key-value files")
	cmd.Flags().StringSliceVar(&o.checks, "check", nil, "check(s) to run")
	cmd.Flags().StringSliceVar(&o.excludeChecks, "exclude-check", nil, "default check(s) to skip")
	cmd.Flags().StringVar(&o.format, "format", o.format, "output format: stylish (default), text, or json")
	cmd.Flags().StringVar(&o.outputFile, "output-file", "", "optional report file path (same format as stdout)")
	cmd.Flags().StringVar(&o.jsonReport, "json-report", "", "write machine-readable JSON report to this path (independent of --format)")
	cmd.Flags().BoolVar(&o.noFail, "no-fail", false, "report findings without exiting non-zero")
	if !fixDefault {
		cmd.Flags().BoolVar(&o.fix, "fix", false, "retranslate fixable findings using the same AI pipeline as run (requires API credentials)")
	}
	cmd.Flags().BoolVar(&o.fixDryRun, "fix-dry-run", false, "with --fix, plan translation tasks without writing targets or calling the API")
	cmd.Flags().IntVar(&o.workers, "workers", 0, "with --fix, number of parallel translation workers (default: number of CPU cores)")
	cmd.Flags().BoolVar(&o.quiet, "quiet", false, "omit warning-severity findings from output and JSON report; exit 0 when only warnings exist (errors and --fix still use the full result)")
	cmd.Flags().StringVar(&o.dictionaryDir, "dictionary-dir", "", "directory of per-locale spellcheck allow-lists ({locale}.txt); overrides spellcheck.dictionary_dir")
	cmd.Flags().StringVar(&o.qaPolicyFile, "qa-policy", "", "versioned cloud QA policy snapshot (overrides qa.policy_file)")
	cmd.Flags().BoolVar(&o.ai, "ai", false, "also run decision-model checks per key (mistranslation, omission, wrong_term, untranslated, tone_mismatch, quality); needs GEMINI_API_KEY or AI_GATEWAY_API_KEY")
	cmd.Flags().StringVar(&o.aiProvider, "ai-provider", "", "with --ai, decision provider: auto (default), gemini or gateway (overrides qa.ai.provider)")
	cmd.Flags().StringVar(&o.aiModel, "ai-model", "", "with --ai, decision model: google/gemini-decision-2 (default) or typesafe-ai/jev (overrides qa.ai.model)")
	cmd.Flags().StringSliceVar(&o.aiChecks, "ai-check", nil, "with --ai, AI check(s) to run (overrides qa.ai.checks)")

	return cmd
}

func checkFormatTelemetryValue(f string) string {
	switch strings.TrimSpace(strings.ToLower(f)) {
	case "stylish", "text", "json":
		return strings.TrimSpace(strings.ToLower(f))
	default:
		return "other"
	}
}

func applyCheckSpanSummary(span trace.Span, s checkSummary) {
	if !span.IsRecording() {
		return
	}
	attrs := []attribute.KeyValue{
		attribute.Int("check.findings_total", s.Total),
		attribute.Int("check.severity_error", summarySeverityCount(s, checkSeverityError)),
		attribute.Int("check.severity_warning", summarySeverityCount(s, checkSeverityWarning)),
	}
	for _, typ := range allCheckTypes {
		if n := s.ByCheck[typ]; n > 0 {
			attrs = append(attrs, attribute.Int("check.type."+typ, n))
		}
	}
	for typ, n := range s.ByCheck {
		if strings.HasPrefix(typ, checkAIPrefix) && n > 0 {
			attrs = append(attrs, attribute.Int("check.type."+typ, n))
		}
	}
	span.SetAttributes(attrs...)
}

func summarySeverityCount(s checkSummary, sev string) int {
	if s.BySeverity == nil {
		return 0
	}
	return s.BySeverity[sev]
}

func runCheck(ctx context.Context, o checkOptions) (checkReport, error) {
	tr := otel.Tracer(cliotel.InstrumentationName)
	if o.diffStdin && strings.TrimSpace(o.file) != "" {
		return checkReport{}, fmt.Errorf("--diff-stdin cannot be combined with --file")
	}

	_, resolveSpan := tr.Start(ctx, "check.resolve")
	cfg, err := config.LoadForCLI(o.configPath)
	if err != nil {
		resolveSpan.SetStatus(codes.Error, "load_config")
		resolveSpan.End()
		return checkReport{}, fmt.Errorf("load config: %w", err)
	}
	if _, err := resolveCheckDictionaryDir(cfg, o.dictionaryDir, o.configPath); err != nil {
		resolveSpan.SetStatus(codes.Error, "resolve_dictionary_dir")
		resolveSpan.End()
		return checkReport{}, err
	}
	locales, err := resolveStatusLocales(cfg, o.locales, o.group)
	if err != nil {
		resolveSpan.SetStatus(codes.Error, "resolve_locales")
		resolveSpan.End()
		return checkReport{}, err
	}
	if len(locales) == 0 {
		err = fmt.Errorf("no locales selected")
		resolveSpan.SetStatus(codes.Error, "no_locales")
		resolveSpan.End()
		return checkReport{}, err
	}
	buckets, err := selectedStatusBuckets(cfg, o.group, o.bucket)
	if err != nil {
		resolveSpan.SetStatus(codes.Error, "resolve_buckets")
		resolveSpan.End()
		return checkReport{}, err
	}
	enabledChecks, err := resolveEnabledChecks(o.checks, o.excludeChecks)
	if err != nil {
		resolveSpan.SetStatus(codes.Error, "resolve_checks")
		resolveSpan.End()
		return checkReport{}, err
	}
	var aiRunner *checkAIRunner
	if o.ai {
		aiRunner, err = newCheckAIRunner(cfg, o)
		if err != nil {
			resolveSpan.SetStatus(codes.Error, "resolve_ai")
			resolveSpan.End()
			return checkReport{}, err
		}
	} else if strings.TrimSpace(o.aiProvider) != "" || strings.TrimSpace(o.aiModel) != "" || len(o.aiChecks) > 0 {
		resolveSpan.End()
		return checkReport{}, fmt.Errorf("--ai-provider, --ai-model and --ai-check require --ai")
	}
	resolveSpan.SetAttributes(
		attribute.Int("check.locale_count", len(locales)),
		attribute.Int("check.bucket_count", len(buckets)),
	)
	resolveSpan.End()

	configRoot, err := config.ConfigDirectory(o.configPath)
	if err != nil {
		return checkReport{}, fmt.Errorf("resolve config directory: %w", err)
	}
	var qaPolicy *qavalidate.Policy
	qaPolicyPath := o.qaPolicyFile
	if qaPolicyPath == "" && cfg.QA != nil {
		qaPolicyPath = cfg.QA.PolicyFile
	}
	if qaPolicyPath != "" {
		if len(o.checks) > 0 || len(o.excludeChecks) > 0 {
			return checkReport{}, fmt.Errorf("--check and --exclude-check cannot be combined with a QA policy")
		}
		if !filepath.IsAbs(qaPolicyPath) {
			qaPolicyPath = filepath.Join(configRoot, qaPolicyPath)
		}
		loaded, err := qavalidate.LoadPolicy(qaPolicyPath)
		if err != nil {
			return checkReport{}, fmt.Errorf("load QA policy: %w", err)
		}
		qaPolicy = &loaded
		aiRunner.useQAPolicyGlossary(qaPolicy)
		filtered := enabledChecks[:0]
		for _, name := range enabledChecks {
			switch name {
			case checkNotLocalized, checkSameAsSource, checkWhitespaceOnly, checkEscapedChar, checkPlaceholder:
				continue
			default:
				filtered = append(filtered, name)
			}
		}
		enabledChecks = filtered
	}

	index, err := buildCheckConfigIndex(cfg, buckets, locales, configRoot)
	if err != nil {
		return checkReport{}, err
	}

	var prefixIndex packPrefixIndex
	if o.prefixID {
		prefixIndex = collectPackPrefixIndex()
	}

	selection, err := buildCheckSelection(index, o.file, o.key, o.prefixID, prefixIndex, configRoot)
	if err != nil {
		return checkReport{}, err
	}
	if o.diffStdin {
		selection, err = buildCheckSelectionFromDiff(index, o.diffContent, o.key, o.prefixID, o.ignoreDuplicateID, prefixIndex, configRoot)
		if err != nil {
			return checkReport{}, err
		}
		enabledChecks = restrictChecksForDiffMode(enabledChecks)
	}

	_, collectSpan := tr.Start(ctx, "check.collect_findings")
	collected, err := collectCheckFindings(ctx, index, enabledChecks, selection, o.prefixID, o.ignoreDuplicateID, prefixIndex, qaPolicy, aiRunner)
	if err != nil {
		collectSpan.SetStatus(codes.Error, "collect_findings")
		collectSpan.End()
		return checkReport{}, err
	}
	collectSpan.End()

	sortCheckFindings(collected.Findings)
	if err := ctx.Err(); err != nil {
		return checkReport{}, err
	}
	if qaPolicy != nil {
		for name, setting := range qaPolicy.Checks {
			if setting.Enabled {
				enabledChecks = append(enabledChecks, name)
			}
		}
		slices.Sort(enabledChecks)
	}
	if aiRunner != nil {
		enabledChecks = append(enabledChecks, aiCheckFindingTypes(aiRunner.opts.Checks)...)
	}
	return checkReport{
		Checks:                  enabledChecks,
		Findings:                collected.Findings,
		Summary:                 summarizeCheckFindings(collected.Findings),
		AI:                      collected.AI,
		sourceEntryKeysByPacked: collected.sourceEntryKeysByPacked,
	}, nil
}

func buildCheckConfigIndex(cfg *config.I18NConfig, buckets, locales []string, configRoot string) (*checkConfigIndex, error) {
	index := &checkConfigIndex{
		sourceByPath:   make(map[string]checkSourceDescriptor),
		targetToSource: make(map[string]checkTargetLookup),
		sourceLocale:   cfg.Locales.Source,
	}

	for _, bucketName := range buckets {
		bucket := cfg.Buckets[bucketName]
		for _, file := range bucket.Files {
			sourcePattern := pathresolver.ResolveSourcePath(file.From, cfg.Locales.Source)
			sourcePaths, err := resolveSourcePathsForStatus(configRoot, sourcePattern)
			if err != nil {
				return nil, fmt.Errorf("resolve source paths for %q: %w", sourcePattern, err)
			}
			for _, sourcePath := range sourcePaths {
				if shouldIgnoreSourcePathForStatus(sourcePath, configRoot, targetLocaleDirNames(cfg.Locales.Targets, cfg.Locales.Mapping)) {
					continue
				}

				desc := checkSourceDescriptor{
					bucketName: bucketName,
					sourcePath: sourcePath,
					targets:    make([]checkTargetDescriptor, 0, len(locales)),
				}
				for _, locale := range locales {
					targetPattern := pathresolver.ResolveTargetPathMapped(file.To, cfg.Locales.Source, locale, cfg.Locales.Mapping)
					targetPath, err := resolveTargetPathForStatus(configRoot, sourcePattern, targetPattern, sourcePath)
					if err != nil {
						return nil, fmt.Errorf("resolve target path for source %q: %w", sourcePath, err)
					}
					desc.targets = append(desc.targets, checkTargetDescriptor{
						locale:     locale,
						targetPath: targetPath,
					})
					index.targetToSource[filepath.Clean(targetPath)] = checkTargetLookup{
						sourcePath: sourcePath,
						locale:     locale,
					}
				}
				index.sources = append(index.sources, desc)
				index.sourceByPath[filepath.Clean(sourcePath)] = desc
			}
		}
	}

	return index, nil
}

func buildCheckSelection(index *checkConfigIndex, sourceFileFilter, keyFilter string, prefixID bool, prefixIndex packPrefixIndex, configRoot string) (checkSelection, error) {
	selection := checkSelection{}

	trimmedKey := strings.TrimSpace(keyFilter)
	if trimmedKey != "" {
		if prefixID {
			trimmedKey = stripCheckPrefixID(trimmedKey, prefixIndex)
		}
		selection.globalKeys = map[string]struct{}{trimmedKey: {}}
	}

	trimmedFile := strings.TrimSpace(sourceFileFilter)
	if trimmedFile == "" {
		return selection, nil
	}
	desc, ok := lookupCheckSourceDescriptor(index, configRoot, trimmedFile)
	if !ok {
		selection.bySource = map[string]checkSourceScope{}
		return selection, nil
	}
	selection.bySource = map[string]checkSourceScope{
		filepath.Clean(desc.sourcePath): {},
	}
	return selection, nil
}

func buildCheckSelectionFromDiff(index *checkConfigIndex, diffContent []byte, keyFilter string, prefixID, ignoreDuplicateID bool, prefixIndex packPrefixIndex, configRoot string) (checkSelection, error) {
	changedFiles, err := parseUnifiedDiffChangedFiles(diffContent)
	if err != nil {
		return checkSelection{}, err
	}

	selection := checkSelection{
		bySource: make(map[string]checkSourceScope),
		diffMode: true,
	}
	filterKey := strings.TrimSpace(keyFilter)
	if prefixID && filterKey != "" {
		filterKey = stripCheckPrefixID(filterKey, prefixIndex)
	}

	for _, changed := range changedFiles {
		changedPath := filepath.Clean(changed.path)
		changedKeys := changed.keys
		if prefixID {
			if _, isSource := lookupCheckSourceDescriptor(index, configRoot, changedPath); isSource {
				var err error
				changedKeys, err = normalizeCheckChangedKeys(changed.keys, prefixIndex, ignoreDuplicateID)
				if err != nil {
					return checkSelection{}, err
				}
			}
		}
		if sourceDesc, ok := lookupCheckSourceDescriptor(index, configRoot, changedPath); ok {
			scope := selection.bySource[filepath.Clean(sourceDesc.sourcePath)]
			scope.keys = intersectChangedKeys(scope.keys, changedKeys, filterKey)
			scope.sourceInDiff = true
			scope.locales = nil
			selection.bySource[filepath.Clean(sourceDesc.sourcePath)] = scope
			continue
		}
		targetLookup, ok := lookupCheckTargetLookup(index, configRoot, changedPath)
		if !ok {
			continue
		}
		scope := selection.bySource[filepath.Clean(targetLookup.sourcePath)]
		scope.keys = intersectChangedKeys(scope.keys, changedKeys, filterKey)
		if !scope.sourceInDiff {
			if scope.locales == nil {
				scope.locales = make(map[string]struct{})
			}
			scope.locales[targetLookup.locale] = struct{}{}
		}
		selection.bySource[filepath.Clean(targetLookup.sourcePath)] = scope
	}

	for sourcePath, scope := range selection.bySource {
		if len(scope.keys) == 0 {
			delete(selection.bySource, sourcePath)
		}
	}

	return selection, nil
}

func intersectChangedKeys(existing, changed map[string]struct{}, filterKey string) map[string]struct{} {
	if len(changed) == 0 {
		return existing
	}
	if existing == nil {
		existing = make(map[string]struct{}, len(changed))
	}
	for key := range changed {
		if filterKey != "" && key != filterKey {
			continue
		}
		existing[key] = struct{}{}
	}
	return existing
}

func restrictChecksForDiffMode(enabledChecks []string) []string {
	allowed := map[string]struct{}{
		checkNotLocalized:      {},
		checkSameAsSource:      {},
		checkWhitespaceOnly:    {},
		checkEscapedChar:       {},
		checkPlaceholder:       {},
		checkHTMLTag:           {},
		checkICUShape:          {},
		checkUnreachablePlural: {},
	}
	out := make([]string, 0, len(enabledChecks))
	for _, check := range enabledChecks {
		if _, ok := allowed[check]; ok {
			out = append(out, check)
		}
	}
	return out
}

func applyCheckQuiet(r checkReport, quiet bool) checkReport {
	if !quiet {
		return r
	}
	return filterCheckReportErrorsOnly(r)
}

func filterCheckReportErrorsOnly(r checkReport) checkReport {
	out := make([]checkFinding, 0, len(r.Findings))
	for _, f := range r.Findings {
		if f.Severity == checkSeverityError {
			out = append(out, f)
		}
	}
	sortCheckFindings(out)
	return checkReport{
		Checks:   r.Checks,
		Findings: out,
		Summary:  summarizeCheckFindings(out),
	}
}

func executeCheckFix(cmd *cobra.Command, parentCtx context.Context, o checkOptions, initial checkReport) (*checkReport, error) {
	targets := buildFixTargetsFromFindings(initial.Findings, initial.sourceEntryKeysByPacked)
	mdScopes := buildFixMarkdownScopesFromFindings(initial.Findings)
	if len(targets) == 0 && len(mdScopes) == 0 {
		_, _ = fmt.Fprintln(cmd.ErrOrStderr(), "check fix: no fixable findings (skipped)")
		return nil, nil
	}
	workers := o.workers
	if workers < 0 {
		return nil, fmt.Errorf("invalid --workers value %d: must be >= 0", workers)
	}
	if workers == 0 {
		workers = runtime.NumCPU()
	}
	if workers < 1 {
		workers = 1
	}
	sourcePaths := uniqueSortedSourcePathsFromFixInputs(targets, mdScopes)

	tr := otel.Tracer(cliotel.InstrumentationName)
	fixCtx, fixSpan := tr.Start(parentCtx, "check.fix.run")
	defer fixSpan.End()
	fixSpan.SetAttributes(
		attribute.Int("check.fix_targets", len(targets)),
		attribute.Int("check.fix_markdown_scopes", len(mdScopes)),
	)

	output := cmd.OutOrStdout()
	// The root context already cancels on SIGINT/SIGTERM; this cancel lets the progress UI stop
	// the run when it captures Ctrl+C as a key press.
	runCtx, stop := context.WithCancel(fixCtx)
	defer stop()

	var renderer *progressui.Renderer
	if progressui.IsEnabled(checkFixProgressMode, output, nil) {
		renderer = progressui.New(output, checkFixProgressMode, progressui.Options{
			Label:       "Fixing translations",
			OnInterrupt: stop,
		})
	}
	if renderer != nil {
		defer renderer.Close()
	}

	runIn := runsvc.Input{
		ConfigPath:        o.configPath,
		Bucket:            o.bucket,
		Group:             o.group,
		SourcePaths:       sourcePaths,
		FixTargets:        targets,
		FixMarkdownScopes: mdScopes,
		Force:             true,
		Prune:             false,
		DryRun:            o.fixDryRun,
		Workers:           workers,
	}
	if renderer != nil {
		runIn.OnEvent = func(event runsvc.Event) {
			applyRunProgressEvent(renderer, event)
		}
	}

	rpt, err := runCheckFixSvc(runCtx, runIn)
	if renderer != nil {
		if err == nil {
			usage := runsvc.NormalizeTokenUsage(rpt.TokenUsage)
			renderer.TokenUsage(usage.PromptTokens, usage.CompletionTokens, usage.TotalTokens)
			renderer.Complete()
		}
	}
	if err != nil {
		fixSpan.SetStatus(codes.Error, "fix_run_service")
		return nil, err
	}
	for _, w := range rpt.Warnings {
		_, _ = fmt.Fprintf(cmd.ErrOrStderr(), "warning: %s\n", w)
	}
	if o.fixDryRun {
		return nil, nil
	}
	if rpt.Failed > 0 {
		fixSpan.SetStatus(codes.Error, "fix_run_failures")
		return nil, fmt.Errorf("check fix: run completed with %d failed task(s)", rpt.Failed)
	}

	_, verifySpan := tr.Start(parentCtx, "check.fix.verify")
	after, err := runCheck(parentCtx, checkVerifyOptions(o))
	if err != nil {
		verifySpan.SetStatus(codes.Error, "verify_rerun")
		verifySpan.End()
		return nil, err
	}
	verifySpan.End()
	after = carryOverCheckAIResults(after, initial)
	if _, err := fmt.Fprintln(cmd.OutOrStdout(), ""); err != nil {
		return nil, err
	}
	if _, err := fmt.Fprintln(cmd.OutOrStdout(), "After fix:"); err != nil {
		return nil, err
	}
	format := strings.ToLower(o.format)
	afterOut := applyCheckQuiet(after, o.quiet)
	if err := writeCheckReport(cmd.OutOrStdout(), afterOut, format); err != nil {
		return nil, fmt.Errorf("write check output after fix: %w", err)
	}
	if o.outputFile != "" {
		var buf bytes.Buffer
		if err := writeCheckReport(&buf, afterOut, format); err != nil {
			return nil, fmt.Errorf("write check output file after fix: %w", err)
		}
		if err := os.WriteFile(o.outputFile, buf.Bytes(), 0o600); err != nil {
			return nil, fmt.Errorf("write output file %q: %w", o.outputFile, err)
		}
	}
	if o.jsonReport != "" {
		if err := writeCheckJSONReportFile(o.jsonReport, afterOut); err != nil {
			return nil, err
		}
	}
	return &after, nil
}

// checkVerifyOptions turns off --ai for the post-fix verify run. --fix never changes AI
// findings (isFixableFindingType excludes them), so a second decision pass only adds cost.
func checkVerifyOptions(o checkOptions) checkOptions {
	o.ai = false
	o.aiProvider = ""
	o.aiModel = ""
	o.aiChecks = nil
	return o
}

// carryOverCheckAIResults copies the AI findings, AI check names and AI summary of the
// first run into the verify report, which was run without --ai.
func carryOverCheckAIResults(after, initial checkReport) checkReport {
	if initial.AI == nil {
		return after
	}
	for _, name := range initial.Checks {
		if strings.HasPrefix(name, checkAIPrefix) {
			after.Checks = append(after.Checks, name)
		}
	}
	for _, f := range initial.Findings {
		if strings.HasPrefix(f.Type, checkAIPrefix) {
			after.Findings = append(after.Findings, f)
		}
	}
	sortCheckFindings(after.Findings)
	after.Summary = summarizeCheckFindings(after.Findings)
	after.AI = initial.AI
	return after
}

func buildFixTargetsFromFindings(findings []checkFinding, sourceEntryKeysByPacked map[string]map[string]string) []runsvc.FixTarget {
	seen := make(map[string]struct{})
	var out []runsvc.FixTarget
	for _, f := range findings {
		if !isFixableFindingType(f.Type) || strings.TrimSpace(f.Key) == "" {
			continue
		}
		entryKey := f.Key
		if packedToSource := sourceEntryKeysByPacked[filepath.Clean(f.SourceFile)]; packedToSource != nil {
			if sourceKey, ok := packedToSource[f.Key]; ok {
				entryKey = sourceKey
			}
		}
		k := fixTargetDedupeKey(f.SourceFile, f.TargetFile, f.Locale, entryKey)
		if _, ok := seen[k]; ok {
			continue
		}
		seen[k] = struct{}{}
		out = append(out, runsvc.FixTarget{
			SourcePath:   f.SourceFile,
			TargetPath:   f.TargetFile,
			TargetLocale: f.Locale,
			EntryKey:     entryKey,
		})
	}
	return out
}

func buildFixMarkdownScopesFromFindings(findings []checkFinding) []runsvc.FixMarkdownScope {
	seen := make(map[string]struct{})
	var out []runsvc.FixMarkdownScope
	for _, f := range findings {
		if f.Type != checkMarkdownAST {
			continue
		}
		if strings.TrimSpace(f.SourceFile) == "" || strings.TrimSpace(f.TargetFile) == "" || strings.TrimSpace(f.Locale) == "" {
			continue
		}
		if !isMarkdownPath(f.TargetFile) {
			continue
		}
		k := fixMarkdownScopeDedupeKey(f.SourceFile, f.TargetFile, f.Locale)
		if _, ok := seen[k]; ok {
			continue
		}
		seen[k] = struct{}{}
		out = append(out, runsvc.FixMarkdownScope{
			SourcePath:   f.SourceFile,
			TargetPath:   f.TargetFile,
			TargetLocale: f.Locale,
		})
	}
	return out
}

func fixMarkdownScopeDedupeKey(sourcePath, targetPath, locale string) string {
	return strings.Join([]string{
		filepath.Clean(sourcePath),
		filepath.Clean(targetPath),
		locale,
	}, "\x00")
}

func fixTargetDedupeKey(sourcePath, targetPath, locale, key string) string {
	return strings.Join([]string{
		filepath.Clean(sourcePath),
		filepath.Clean(targetPath),
		locale,
		key,
	}, "\x00")
}

func isFixableFindingType(t string) bool {
	switch t {
	case checkNotLocalized, checkWhitespaceOnly, checkEscapedChar, checkPlaceholder, checkHTMLTag, checkICUShape, checkUnreachablePlural:
		return true
	default:
		return false
	}
}

func uniqueSortedSourcePathsFromFixInputs(targets []runsvc.FixTarget, mdScopes []runsvc.FixMarkdownScope) []string {
	seen := make(map[string]struct{})
	var out []string
	for _, t := range targets {
		p := filepath.Clean(t.SourcePath)
		if _, ok := seen[p]; ok {
			continue
		}
		seen[p] = struct{}{}
		out = append(out, t.SourcePath)
	}
	for _, ms := range mdScopes {
		p := filepath.Clean(ms.SourcePath)
		if _, ok := seen[p]; ok {
			continue
		}
		seen[p] = struct{}{}
		out = append(out, ms.SourcePath)
	}
	slices.Sort(out)
	return out
}

func resolveEnabledChecks(includes, excludes []string) ([]string, error) {
	known := make(map[string]struct{}, len(allCheckTypes))
	for _, name := range allCheckTypes {
		known[name] = struct{}{}
	}
	validate := func(values []string, flag string) error {
		for _, value := range values {
			if _, ok := known[value]; !ok {
				return fmt.Errorf("unknown %s %q", flag, value)
			}
		}
		return nil
	}
	if err := validate(includes, "check"); err != nil {
		return nil, err
	}
	if err := validate(excludes, "exclude-check"); err != nil {
		return nil, err
	}
	if len(includes) > 0 {
		if len(excludes) > 0 {
			_, _ = fmt.Fprintln(os.Stderr, "warning: --exclude-check is ignored when --check is provided")
		}
		return slices.Clone(includes), nil
	}
	excluded := make(map[string]struct{}, len(excludes))
	for _, name := range excludes {
		excluded[name] = struct{}{}
	}
	enabled := make([]string, 0, len(allCheckTypes))
	for _, name := range allCheckTypes {
		if _, skip := excluded[name]; skip {
			continue
		}
		enabled = append(enabled, name)
	}
	if len(enabled) == 0 {
		return nil, fmt.Errorf("no checks enabled")
	}
	return enabled, nil
}

func stripCheckPrefixID(id string, prefixIndex packPrefixIndex) string {
	return stripPackPrefixID(id, prefixIndex)
}

func normalizeCheckSourceEntries(entries map[string]string, prefixIndex packPrefixIndex, ignoreDuplicateID bool) (map[string]string, map[string]string, error) {
	if len(entries) == 0 {
		return entries, nil, nil
	}

	out := make(map[string]string, len(entries))
	packedToSource := make(map[string]string, len(entries))
	ids := make([]string, 0, len(entries))
	for id := range entries {
		ids = append(ids, id)
	}
	slices.Sort(ids)

	for _, id := range ids {
		packedID := stripCheckPrefixID(id, prefixIndex)
		if existingSourceID, ok := packedToSource[packedID]; ok {
			if ignoreDuplicateID {
				continue
			}
			return nil, nil, packPrefixIDCollisionError(existingSourceID, id, packedID)
		}
		packedToSource[packedID] = id
		out[packedID] = entries[id]
	}

	return out, packedToSource, nil
}

func normalizeCheckChangedKeys(changed map[string]struct{}, prefixIndex packPrefixIndex, ignoreDuplicateID bool) (map[string]struct{}, error) {
	if len(changed) == 0 {
		return changed, nil
	}
	out := make(map[string]struct{}, len(changed))
	sourceByPackedID := make(map[string]string, len(changed))
	keys := make([]string, 0, len(changed))
	for key := range changed {
		keys = append(keys, key)
	}
	slices.Sort(keys)

	for _, key := range keys {
		packedID := stripCheckPrefixID(key, prefixIndex)
		if existingSourceID, ok := sourceByPackedID[packedID]; ok {
			if ignoreDuplicateID {
				continue
			}
			return nil, packPrefixIDCollisionError(existingSourceID, key, packedID)
		}
		sourceByPackedID[packedID] = key
		out[packedID] = struct{}{}
	}
	return out, nil
}

// checkSourceJob is one selected source file and its parsed entries.
type checkSourceJob struct {
	desc           checkSourceDescriptor
	entries        map[string]string
	packedToSource map[string]string
}

// checkPairResult holds the findings and cloud QA segments for one source/target pair.
type checkPairResult struct {
	findings    []checkFinding
	qaSegments  []qavalidate.Segment
	qaLocations []cloudQALocation
}

func collectCheckFindings(ctx context.Context, index *checkConfigIndex, enabledChecks []string, selection checkSelection, prefixID, ignoreDuplicateID bool, prefixIndex packPrefixIndex, qaPolicy *qavalidate.Policy, aiRunner *checkAIRunner) (checkReport, error) {
	parser := translationfileparser.NewDefaultStrategy()
	files := newCheckFileCache()
	resolver := &checkLocationResolver{files: files}
	checkSet := make(map[string]struct{}, len(enabledChecks))
	for _, check := range enabledChecks {
		checkSet[check] = struct{}{}
	}
	workers := runtime.GOMAXPROCS(0)

	sources := make([]checkSourceJob, 0, len(index.sources))
	for _, sourceDesc := range index.sources {
		if selection.allowsSource(sourceDesc.sourcePath) {
			sources = append(sources, checkSourceJob{desc: sourceDesc})
		}
	}
	sourceGroup, sourceCtx := errgroup.WithContext(ctx)
	sourceGroup.SetLimit(workers)
	for i := range sources {
		sourceGroup.Go(func() error {
			if err := sourceCtx.Err(); err != nil {
				return err
			}
			job := &sources[i]
			entries, err := readCheckSourceEntries(parser, files, job.desc.sourcePath, index.sourceLocale)
			if err != nil {
				return err
			}
			if prefixID {
				entries, job.packedToSource, err = normalizeCheckSourceEntries(entries, prefixIndex, ignoreDuplicateID)
				if err != nil {
					return err
				}
			}
			job.entries = entries
			return nil
		})
	}
	if err := sourceGroup.Wait(); err != nil {
		return checkReport{}, checkContextError(ctx, err)
	}

	type pairJob struct {
		source *checkSourceJob
		target checkTargetDescriptor
	}
	sourceEntryKeysByPacked := make(map[string]map[string]string)
	var pairs []pairJob
	for i := range sources {
		source := &sources[i]
		if len(source.packedToSource) > 0 {
			sourceEntryKeysByPacked[filepath.Clean(source.desc.sourcePath)] = source.packedToSource
		}
		for _, target := range source.desc.targets {
			if selection.allowsLocale(source.desc.sourcePath, target.locale) {
				pairs = append(pairs, pairJob{source: source, target: target})
			}
		}
	}

	results := make([]checkPairResult, len(pairs))
	pairGroup, pairCtx := errgroup.WithContext(ctx)
	pairGroup.SetLimit(workers)
	for i, pair := range pairs {
		pairGroup.Go(func() error {
			if err := pairCtx.Err(); err != nil {
				return err
			}
			result, err := collectCheckPairFindings(pairCtx, parser, files, resolver, pair.source.desc.bucketName, pair.source.desc.sourcePath, pair.target, pair.source.entries, checkSet, selection, qaPolicy != nil || aiRunner != nil)
			if err != nil {
				return err
			}
			results[i] = result
			return nil
		})
	}
	if err := pairGroup.Wait(); err != nil {
		return checkReport{}, checkContextError(ctx, err)
	}

	// Not nil: reports without findings have an empty list in JSON.
	findings := []checkFinding{}
	var qaSegments []qavalidate.Segment
	var qaLocations []cloudQALocation
	for _, result := range results {
		findings = append(findings, result.findings...)
		qaSegments = append(qaSegments, result.qaSegments...)
		qaLocations = append(qaLocations, result.qaLocations...)
	}
	if qaPolicy != nil && len(qaSegments) > 0 {
		report, err := qavalidate.ValidateBatch(ctx, qaSegments, *qaPolicy)
		if err != nil {
			return checkReport{}, err
		}
		for i, result := range report.Results {
			location := qaLocations[i]
			for _, check := range result.Checks {
				annotationFile, annotationLine := resolver.resolve(location.sourcePath, location.targetPath,
					location.key, location.sourceValue, location.targetValue, location.missing)
				findings = append(findings, checkFinding{
					Type: check.CheckType, Severity: check.Severity, Bucket: location.bucket,
					Locale: location.locale, SourceFile: location.sourcePath, TargetFile: location.targetPath,
					Key: location.key, Message: check.Message, AnnotationFile: annotationFile,
					AnnotationLine: annotationLine,
				})
			}
		}
	}

	var aiSummary *checkAISummary
	if aiRunner != nil {
		aiFindings, summary, err := aiRunner.run(ctx, resolver, index.sourceLocale, qaLocations)
		if err != nil {
			return checkReport{}, checkContextError(ctx, err)
		}
		findings = append(findings, aiFindings...)
		aiSummary = &summary
	}

	return checkReport{
		Findings:                findings,
		AI:                      aiSummary,
		sourceEntryKeysByPacked: sourceEntryKeysByPacked,
	}, nil
}

// checkContextError prefers the caller's cancellation over the errors it caused in workers.
func checkContextError(ctx context.Context, err error) error {
	if ctxErr := ctx.Err(); ctxErr != nil {
		return ctxErr
	}
	return err
}

// collectCheckPairFindings checks one source/target pair. With collectSegments it also returns
// every selected key as a segment for the cloud QA policy and --ai.
func collectCheckPairFindings(ctx context.Context, parser *translationfileparser.Strategy, files *checkFileCache, resolver *checkLocationResolver, bucketName, sourcePath string, target checkTargetDescriptor, sourceEntries map[string]string, checkSet map[string]struct{}, selection checkSelection, collectSegments bool) (checkPairResult, error) {
	var result checkPairResult
	targetEntries, targetExists, err := readCheckTargetEntries(parser, files, sourcePath, target.targetPath, target.locale)
	if err != nil {
		return result, err
	}
	if !targetExists {
		if selection.shouldRunFileScopedChecks() {
			if _, ok := checkSet[checkMissingTargetFile]; ok {
				annotationFile, annotationLine := resolver.resolve(sourcePath, target.targetPath, "", "", "", true)
				result.findings = append(result.findings, checkFinding{
					Type:           checkMissingTargetFile,
					Severity:       severityForCheck(checkMissingTargetFile),
					Bucket:         bucketName,
					Locale:         target.locale,
					SourceFile:     sourcePath,
					TargetFile:     target.targetPath,
					Message:        "target file does not exist",
					AnnotationFile: annotationFile,
					AnnotationLine: annotationLine,
				})
			}
		}
		if collectSegments {
			appendCloudQASegments(&result.qaSegments, &result.qaLocations, selection, bucketName, target.locale, sourcePath, target.targetPath, sourceEntries, nil, true)
		}
		return result, nil
	}

	result.findings = append(result.findings, collectEntryCheckFindings(ctx, resolver, bucketName, target.locale, sourcePath, target.targetPath, sourceEntries, targetEntries, checkSet, selection)...)
	if err := ctx.Err(); err != nil {
		return result, err
	}
	if collectSegments {
		appendCloudQASegments(&result.qaSegments, &result.qaLocations, selection, bucketName, target.locale, sourcePath, target.targetPath, sourceEntries, targetEntries, false)
	}
	if selection.shouldRunFileScopedChecks() && hasCheck(checkSet, checkMarkdownAST) && isMarkdownPath(target.targetPath) {
		result.findings = append(result.findings, collectMarkdownASTParityFindings(resolver, bucketName, target.locale, sourcePath, target.targetPath)...)
	}
	return result, nil
}

type cloudQALocation struct {
	bucket, locale, sourcePath, targetPath, key, sourceValue, targetValue string
	missing                                                               bool
}

func appendCloudQASegments(
	qaSegments *[]qavalidate.Segment,
	qaLocations *[]cloudQALocation,
	selection checkSelection,
	bucket, locale, sourcePath, targetPath string,
	sourceEntries map[string]string,
	targetEntries map[string]string,
	targetFileMissing bool,
) {
	keys := make([]string, 0, len(sourceEntries))
	for key := range sourceEntries {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	for _, key := range keys {
		if !selection.allowsKey(sourcePath, key) {
			continue
		}
		sourceValue := sourceEntries[key]
		targetValue := ""
		missing := targetFileMissing
		if !targetFileMissing {
			var ok bool
			targetValue, ok = targetEntries[key]
			missing = !ok
		}
		*qaSegments = append(*qaSegments, qavalidate.Segment{
			ID: fmt.Sprint(len(*qaSegments)), SourceText: sourceValue, TargetText: targetValue,
			SourcePath: sourcePath, TargetLocale: locale,
		})
		*qaLocations = append(*qaLocations, cloudQALocation{
			bucket, locale, sourcePath, targetPath, key, sourceValue, targetValue, missing,
		})
	}
}

func readCheckSourceEntries(parser *translationfileparser.Strategy, files *checkFileCache, sourcePath, sourceLocale string) (map[string]string, error) {
	content, err := files.read(sourcePath)
	if err != nil {
		return nil, err
	}
	entries, _, err := parser.ParseSource(sourcePath, content, sourceLocale)
	if err != nil {
		return nil, fmt.Errorf("parse translation file %q: %w", sourcePath, err)
	}
	return entries, nil
}

// readCheckTargetEntries returns the target entries keyed like the source. A missing target
// file reports exists=false without an error.
func readCheckTargetEntries(parser *translationfileparser.Strategy, files *checkFileCache, sourcePath, targetPath, locale string) (map[string]string, bool, error) {
	ext := strings.ToLower(filepath.Ext(targetPath))
	isMarkdown := ext == ".md" || ext == ".mdx"
	isAsciiDoc := translationfileparser.IsAsciiDocDocumentExtension(targetPath)
	isPlainText := translationfileparser.IsPlainTextDocumentExtension(targetPath)

	var sourceContent []byte
	if isMarkdown || isAsciiDoc || isPlainText {
		content, err := files.read(sourcePath)
		if err != nil {
			return nil, false, err
		}
		sourceContent = content
	}
	targetContent, err := files.read(targetPath)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return nil, false, nil
		}
		return nil, false, err
	}

	switch {
	case isMarkdown:
		mdx := ext == ".mdx"
		sourceDoc, err := files.markdownDocument(sourcePath, mdx)
		if err != nil {
			return nil, false, err
		}
		targetDoc, err := files.markdownDocument(targetPath, mdx)
		if err != nil {
			return nil, false, err
		}
		return sourceDoc.AlignTargetDocument(targetDoc), true, nil
	case isAsciiDoc:
		sourceDoc, err := files.asciiDocDocument(sourcePath)
		if err != nil {
			return nil, false, err
		}
		targetDoc, err := files.asciiDocDocument(targetPath)
		if err != nil {
			return nil, false, err
		}
		return sourceDoc.AlignTargetDocument(targetDoc), true, nil
	case isPlainText:
		return translationfileparser.AlignPlainTextTargetToSource(sourceContent, targetContent), true, nil
	case ext == ".xcstrings" || ext == ".csv" || ext == ".tsv":
		entries, err := parser.ParseWithLocale(targetPath, targetContent, locale)
		if err != nil {
			return nil, false, fmt.Errorf("parse translation file %q: %w", targetPath, err)
		}
		return entries, true, nil
	default:
		entries, _, err := parser.ParseSource(targetPath, targetContent, "")
		if err != nil {
			return nil, false, fmt.Errorf("parse translation file %q: %w", targetPath, err)
		}
		return entries, true, nil
	}
}

// checkCancelInterval is how many keys collectEntryCheckFindings processes between cancellation checks.
const checkCancelInterval = 1024

// collectEntryCheckFindings returns early with partial findings when ctx is cancelled; callers
// check ctx.Err() before using the result.
func collectEntryCheckFindings(ctx context.Context, resolver *checkLocationResolver, bucketName, locale, sourcePath, targetPath string, sourceEntries, targetEntries map[string]string, checkSet map[string]struct{}, selection checkSelection) []checkFinding {
	keys := make([]string, 0, len(sourceEntries))
	for key := range sourceEntries {
		keys = append(keys, key)
	}
	slices.Sort(keys)

	findings := make([]checkFinding, 0)
	for i, key := range keys {
		if i%checkCancelInterval == 0 && ctx.Err() != nil {
			return findings
		}
		if !selection.allowsKey(sourcePath, key) {
			continue
		}
		sourceValue := sourceEntries[key]
		targetValue, hasTargetKey := targetEntries[key]
		isWhitespaceOnlyTarget := hasTargetKey && targetValue != "" && strings.TrimSpace(targetValue) == ""
		reportedMissingOrEmpty := false

		if _, ok := checkSet[checkNotLocalized]; ok && isMissingOrEmptyTarget(sourceValue, targetValue, hasTargetKey) {
			reportedMissingOrEmpty = true
			annotationFile, annotationLine := resolver.resolve(sourcePath, targetPath, key, sourceValue, targetValue, !hasTargetKey)
			findings = append(findings, checkFinding{
				Type:           checkNotLocalized,
				Severity:       severityForCheck(checkNotLocalized),
				Bucket:         bucketName,
				Locale:         locale,
				SourceFile:     sourcePath,
				TargetFile:     targetPath,
				Key:            key,
				Message:        describeNotLocalized(sourceValue, targetValue, hasTargetKey),
				AnnotationFile: annotationFile,
				AnnotationLine: annotationLine,
			})
		}
		if _, ok := checkSet[checkSameAsSource]; ok && isSameAsSourceText(sourceValue, targetValue, hasTargetKey) {
			annotationFile, annotationLine := resolver.resolve(sourcePath, targetPath, key, sourceValue, targetValue, false)
			findings = append(findings, checkFinding{
				Type:           checkSameAsSource,
				Severity:       severityForCheck(checkSameAsSource),
				Bucket:         bucketName,
				Locale:         locale,
				SourceFile:     sourcePath,
				TargetFile:     targetPath,
				Key:            key,
				Message:        describeSameAsSource(),
				AnnotationFile: annotationFile,
				AnnotationLine: annotationLine,
			})
		}
		if !hasTargetKey {
			continue
		}
		if reportedMissingOrEmpty && isWhitespaceOnlyTarget {
			continue
		}
		if _, ok := checkSet[checkWhitespaceOnly]; ok && isWhitespaceOnlyTarget {
			annotationFile, annotationLine := resolver.resolve(sourcePath, targetPath, key, sourceValue, targetValue, false)
			findings = append(findings, checkFinding{
				Type:           checkWhitespaceOnly,
				Severity:       severityForCheck(checkWhitespaceOnly),
				Bucket:         bucketName,
				Locale:         locale,
				SourceFile:     sourcePath,
				TargetFile:     targetPath,
				Key:            key,
				Message:        "target value contains only whitespace",
				AnnotationFile: annotationFile,
				AnnotationLine: annotationLine,
			})
		}
		if _, ok := checkSet[checkEscapedChar]; ok {
			if tokens := segmentvalidate.IntroducedEscapedChars(sourceValue, targetValue); len(tokens) > 0 {
				annotationFile, annotationLine := resolver.resolve(sourcePath, targetPath, key, sourceValue, targetValue, false)
				findings = append(findings, checkFinding{
					Type:           checkEscapedChar,
					Severity:       severityForCheck(checkEscapedChar),
					Bucket:         bucketName,
					Locale:         locale,
					SourceFile:     sourcePath,
					TargetFile:     targetPath,
					Key:            key,
					Message:        describeEscapedCharMismatch(tokens),
					AnnotationFile: annotationFile,
					AnnotationLine: annotationLine,
				})
			}
		}
		if _, ok := checkSet[checkHTMLTag]; ok && htmltagparity.Mismatch(sourceValue, targetValue) {
			annotationFile, annotationLine := resolver.resolve(sourcePath, targetPath, key, sourceValue, targetValue, false)
			findings = append(findings, checkFinding{
				Type:           checkHTMLTag,
				Severity:       severityForCheck(checkHTMLTag),
				Bucket:         bucketName,
				Locale:         locale,
				SourceFile:     sourcePath,
				TargetFile:     targetPath,
				Key:            key,
				Message:        "html tag structure differs from source",
				AnnotationFile: annotationFile,
				AnnotationLine: annotationLine,
			})
		}
		shouldCheckInvariant := hasCheck(checkSet, checkPlaceholder) || (hasCheck(checkSet, checkICUShape) && !isProseDocumentPath(targetPath))
		if shouldCheckInvariant {
			diags := validateCheckInvariant(storage.Entry{Key: key, Locale: locale, Value: targetValue}, storage.Entry{Key: key, Locale: locale, Value: sourceValue})
			if _, ok := checkSet[checkPlaceholder]; ok {
				for _, diag := range diags {
					if strings.Contains(diag, "placeholder parity mismatch") || strings.Contains(diag, "placeholder count mismatch") {
						annotationFile, annotationLine := resolver.resolve(sourcePath, targetPath, key, sourceValue, targetValue, false)
						findings = append(findings, checkFinding{
							Type:           checkPlaceholder,
							Severity:       severityForCheck(checkPlaceholder),
							Bucket:         bucketName,
							Locale:         locale,
							SourceFile:     sourcePath,
							TargetFile:     targetPath,
							Key:            key,
							Message:        diag,
							AnnotationFile: annotationFile,
							AnnotationLine: annotationLine,
						})
					}
				}
			}
			if _, ok := checkSet[checkICUShape]; ok && !isProseDocumentPath(targetPath) {
				for _, diag := range diags {
					if strings.Contains(diag, "ICU parity mismatch") || strings.Contains(diag, "invalid ICU/braces structure") || strings.Contains(diag, "duplicate # tokens") {
						annotationFile, annotationLine := resolver.resolve(sourcePath, targetPath, key, sourceValue, targetValue, false)
						findings = append(findings, checkFinding{
							Type:           checkICUShape,
							Severity:       severityForCheck(checkICUShape),
							Bucket:         bucketName,
							Locale:         locale,
							SourceFile:     sourcePath,
							TargetFile:     targetPath,
							Key:            key,
							Message:        diag,
							AnnotationFile: annotationFile,
							AnnotationLine: annotationLine,
						})
					}
				}
			}
		}
		if _, ok := checkSet[checkUnreachablePlural]; ok && !isProseDocumentPath(targetPath) {
			if cases := segmentvalidate.UnreachablePluralCases(locale, targetValue); len(cases) > 0 {
				annotationFile, annotationLine := resolver.resolve(sourcePath, targetPath, key, sourceValue, targetValue, false)
				findings = append(findings, checkFinding{
					Type:           checkUnreachablePlural,
					Severity:       severityForCheck(checkUnreachablePlural),
					Bucket:         bucketName,
					Locale:         locale,
					SourceFile:     sourcePath,
					TargetFile:     targetPath,
					Key:            key,
					Message:        segmentvalidate.UnreachablePluralMessage(locale, cases),
					AnnotationFile: annotationFile,
					AnnotationLine: annotationLine,
				})
			}
		}
	}

	if _, ok := checkSet[checkOrphanedKey]; ok {
		orphanedKeys := make([]string, 0)
		for key := range targetEntries {
			if _, exists := sourceEntries[key]; !exists {
				orphanedKeys = append(orphanedKeys, key)
			}
		}
		slices.Sort(orphanedKeys)
		for _, key := range orphanedKeys {
			if !selection.allowsKey(sourcePath, key) {
				continue
			}
			annotationFile, annotationLine := resolver.resolve(sourcePath, targetPath, key, "", targetEntries[key], false)
			findings = append(findings, checkFinding{
				Type:           checkOrphanedKey,
				Severity:       severityForCheck(checkOrphanedKey),
				Bucket:         bucketName,
				Locale:         locale,
				SourceFile:     sourcePath,
				TargetFile:     targetPath,
				Key:            key,
				Message:        "target key is not present in source",
				AnnotationFile: annotationFile,
				AnnotationLine: annotationLine,
			})
		}
	}

	return findings
}

func collectMarkdownASTParityFindings(resolver *checkLocationResolver, bucketName, locale, sourcePath, targetPath string) []checkFinding {
	files := resolver.files
	sourceContent, sourceErr := files.read(sourcePath)
	targetContent, targetErr := files.read(targetPath)
	if sourceErr != nil || targetErr != nil || len(sourceContent) == 0 || len(targetContent) == 0 {
		return nil
	}
	sourceDoc, err := files.markdownDocument(sourcePath, strings.EqualFold(filepath.Ext(sourcePath), ".mdx"))
	if err != nil {
		return nil
	}
	targetDoc, err := files.markdownDocument(targetPath, strings.EqualFold(filepath.Ext(targetPath), ".mdx"))
	if err != nil {
		return nil
	}
	sourcePaths := sourceDoc.ASTPaths()
	targetPaths := targetDoc.ASTPaths()

	sourceSet := make(map[string]struct{}, len(sourcePaths))
	for _, path := range sourcePaths {
		sourceSet[path] = struct{}{}
	}
	targetSet := make(map[string]struct{}, len(targetPaths))
	for _, path := range targetPaths {
		targetSet[path] = struct{}{}
	}

	var findings []checkFinding

	missingPaths := make([]string, 0)
	for _, path := range sourcePaths {
		if _, ok := targetSet[path]; !ok {
			missingPaths = append(missingPaths, path)
		}
	}
	slices.Sort(missingPaths)
	missingAnnotationFile, missingAnnotationLine := resolver.resolve(sourcePath, targetPath, "", "", "", true)
	for _, path := range missingPaths {
		findings = append(findings, checkFinding{
			Type:           checkMarkdownAST,
			Severity:       severityForCheck(checkMarkdownAST),
			Bucket:         bucketName,
			Locale:         locale,
			SourceFile:     sourcePath,
			TargetFile:     targetPath,
			Key:            "",
			Message:        fmt.Sprintf("markdown AST parity mismatch: target is missing source path %q", path),
			AnnotationFile: missingAnnotationFile,
			AnnotationLine: missingAnnotationLine,
		})
	}

	extraPaths := make([]string, 0)
	for _, path := range targetPaths {
		if _, ok := sourceSet[path]; !ok {
			extraPaths = append(extraPaths, path)
		}
	}
	slices.Sort(extraPaths)
	extraAnnotationFile, extraAnnotationLine := resolver.resolve(sourcePath, targetPath, "", "", "", false)
	for _, path := range extraPaths {
		findings = append(findings, checkFinding{
			Type:           checkMarkdownAST,
			Severity:       severityForCheck(checkMarkdownAST),
			Bucket:         bucketName,
			Locale:         locale,
			SourceFile:     sourcePath,
			TargetFile:     targetPath,
			Key:            "",
			Message:        fmt.Sprintf("markdown AST parity mismatch: target has unexpected path %q", path),
			AnnotationFile: extraAnnotationFile,
			AnnotationLine: extraAnnotationLine,
		})
	}

	return findings
}

func (s checkSelection) allowsSource(sourcePath string) bool {
	if len(s.bySource) == 0 {
		return !s.diffMode
	}
	_, ok := s.bySource[filepath.Clean(sourcePath)]
	return ok
}

func (s checkSelection) allowsLocale(sourcePath, locale string) bool {
	if len(s.bySource) == 0 {
		return true
	}
	scope, ok := s.bySource[filepath.Clean(sourcePath)]
	if !ok {
		return false
	}
	if len(scope.locales) == 0 {
		return true
	}
	_, ok = scope.locales[locale]
	return ok
}

func (s checkSelection) allowsKey(sourcePath, key string) bool {
	if len(s.bySource) > 0 {
		scope, ok := s.bySource[filepath.Clean(sourcePath)]
		if !ok {
			return false
		}
		if len(scope.keys) > 0 {
			if _, ok := scope.keys[key]; !ok {
				return false
			}
		} else if s.diffMode {
			return false
		}
	}
	if len(s.globalKeys) == 0 {
		return true
	}
	_, ok := s.globalKeys[key]
	return ok
}

func (s checkSelection) shouldRunFileScopedChecks() bool {
	return !s.diffMode && len(s.globalKeys) == 0
}

func parseUnifiedDiffChangedFiles(content []byte) ([]diffChangedFile, error) {
	diffText := strings.ReplaceAll(string(content), "\r\n", "\n")
	if strings.TrimSpace(diffText) == "" {
		return nil, fmt.Errorf("read diff from stdin: input is empty")
	}

	lines := strings.Split(diffText, "\n")
	files := make(map[string]map[string]struct{})
	var currentPath string
	sawPatch := false
	inHunk := false
	var stack []string

	for _, rawLine := range lines {
		line := strings.TrimRight(rawLine, "\r")
		switch {
		case strings.HasPrefix(line, "diff --git "):
			sawPatch = true
			currentPath = ""
			inHunk = false
			stack = nil
		case strings.HasPrefix(line, "+++ "):
			sawPatch = true
			path := parseDiffPath(strings.TrimSpace(strings.TrimPrefix(line, "+++ ")))
			if path == "" {
				currentPath = ""
				inHunk = false
				stack = nil
				continue
			}
			currentPath = path
			inHunk = false
			stack = nil
			if _, ok := files[currentPath]; !ok {
				files[currentPath] = make(map[string]struct{})
			}
		case strings.HasPrefix(line, "@@ "):
			if currentPath == "" {
				continue
			}
			inHunk = true
			stack = nil
		default:
			if !inHunk || currentPath == "" || line == "" {
				continue
			}
			if line[0] != ' ' && line[0] != '+' && line[0] != '-' {
				continue
			}
			if line[0] == ' ' {
				stack = advanceDiffKeyStack(strings.TrimSpace(line[1:]), stack)
				if _, nextStack, ok := parseDiffTranslationKeyLine(line, stack); ok {
					stack = nextStack
				}
				continue
			}
			if key, nextStack, ok := parseDiffTranslationKeyLine(line, stack); ok {
				stack = nextStack
				if key != "" {
					files[currentPath][key] = struct{}{}
				}
				continue
			}
			stack = advanceDiffKeyStack(strings.TrimSpace(line[1:]), stack)
		}
	}

	if !sawPatch {
		return nil, fmt.Errorf("read diff from stdin: malformed unified diff")
	}

	changedFiles := make([]diffChangedFile, 0, len(files))
	for path, keys := range files {
		if !isDiffKeyValueSupportedPath(path) {
			continue
		}
		changedFiles = append(changedFiles, diffChangedFile{path: path, keys: keys})
	}
	slices.SortFunc(changedFiles, func(a, b diffChangedFile) int {
		return strings.Compare(a.path, b.path)
	})
	return changedFiles, nil
}

func parseDiffPath(raw string) string {
	if raw == "" || raw == "/dev/null" {
		return ""
	}
	if idx := strings.IndexByte(raw, '\t'); idx >= 0 {
		raw = raw[:idx]
	}
	raw = strings.TrimSpace(strings.Trim(raw, `"`))
	switch {
	case strings.HasPrefix(raw, "a/"), strings.HasPrefix(raw, "b/"):
		return raw[2:]
	default:
		return raw
	}
}

func isDiffKeyValueSupportedPath(path string) bool {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".json", ".jsonc", ".arb":
		return true
	default:
		return false
	}
}

func parseDiffTranslationKeyLine(line string, stack []string) (string, []string, bool) {
	content := strings.TrimSpace(line[1:])
	if content == "" || strings.HasPrefix(content, "//") || strings.HasPrefix(content, "/*") {
		return "", stack, false
	}
	for len(content) > 0 && content[0] == '}' {
		if len(stack) > 0 {
			stack = stack[:len(stack)-1]
		}
		content = strings.TrimSpace(content[1:])
	}
	if !strings.HasPrefix(content, `"`) {
		return "", stack, false
	}
	key, remainder, ok := parseJSONObjectKey(content)
	if !ok {
		return "", stack, false
	}
	if strings.HasPrefix(key, "@") {
		if strings.HasPrefix(remainder, "{") {
			nextStack := append(append([]string(nil), stack...), key)
			return "", nextStack, true
		}
		return "", stack, false
	}
	for _, segment := range stack {
		if strings.HasPrefix(segment, "@") {
			if strings.HasPrefix(remainder, "{") {
				nextStack := append(append([]string(nil), stack...), key)
				return "", nextStack, true
			}
			return "", stack, false
		}
	}

	fullKey := key
	if len(stack) > 0 {
		fullKey = strings.Join(append(append([]string(nil), stack...), key), ".")
	}

	if strings.HasPrefix(remainder, "{") {
		nextStack := append(append([]string(nil), stack...), key)
		return normalizeChangedDiffKey(fullKey), nextStack, true
	}
	return normalizeChangedDiffKey(fullKey), stack, true
}

func parseJSONObjectKey(content string) (string, string, bool) {
	if !strings.HasPrefix(content, `"`) {
		return "", "", false
	}
	escaped := false
	for i := 1; i < len(content); i++ {
		switch {
		case escaped:
			escaped = false
		case content[i] == '\\':
			escaped = true
		case content[i] == '"':
			rawKey := content[1:i]
			var key string
			if err := json.Unmarshal([]byte(`"`+rawKey+`"`), &key); err != nil {
				return "", "", false
			}
			remainder := strings.TrimSpace(content[i+1:])
			if !strings.HasPrefix(remainder, ":") {
				return "", "", false
			}
			return key, strings.TrimSpace(remainder[1:]), true
		}
	}
	return "", "", false
}

func advanceDiffKeyStack(content string, stack []string) []string {
	for len(content) > 0 && content[0] == '}' {
		if len(stack) > 0 {
			stack = stack[:len(stack)-1]
		}
		content = strings.TrimSpace(content[1:])
	}
	return stack
}

func normalizeChangedDiffKey(key string) string {
	if strings.HasSuffix(key, ".defaultMessage") {
		return strings.TrimSuffix(key, ".defaultMessage")
	}
	return key
}

func hasCheck(checkSet map[string]struct{}, name string) bool {
	_, ok := checkSet[name]
	return ok
}

func isMarkdownPath(path string) bool {
	ext := strings.ToLower(filepath.Ext(path))
	return ext == ".md" || ext == ".mdx"
}

func isProseDocumentPath(path string) bool {
	return isMarkdownPath(path) ||
		translationfileparser.IsAsciiDocDocumentExtension(path) ||
		translationfileparser.IsPlainTextDocumentExtension(path)
}

func validateCheckInvariant(candidate, baseline storage.Entry) []string {
	baseInv, baseErr := icuparser.ParseInvariant(baseline.Value)
	candInv, candErr := icuparser.ParseInvariant(candidate.Value)

	var diags []string
	if baseErr != nil || candErr != nil {
		if baseErr == nil && candErr != nil {
			diags = append(diags, fmt.Sprintf("invalid ICU/braces structure in candidate: %v", candErr))
		}
		return diags
	}
	if !icuparser.SamePlaceholderSet(baseInv.Placeholders, candInv.Placeholders) {
		diags = append(diags, fmt.Sprintf("placeholder parity mismatch (expected %v, got %v)", baseInv.Placeholders, candInv.Placeholders))
	}
	if err := segmentvalidate.ValidateExtraPlaceholderParity(baseline.Value, candidate.Value); err != nil {
		diags = append(diags, err.Error())
	}
	sameBlocks := icuparser.SameICUBlocks(baseInv.ICUBlocks, candInv.ICUBlocks)
	if !sameBlocks {
		diags = append(diags, fmt.Sprintf("ICU parity mismatch (expected %s, got %s)", icuparser.FormatICUBlocks(baseInv.ICUBlocks), icuparser.FormatICUBlocks(candInv.ICUBlocks)))
	}
	if len(diags) == 0 && sameBlocks {
		if diag := placeholderCountDiag(baseline.Value, candidate.Value); diag != "" {
			diags = append(diags, diag)
		}
	}
	if icuparser.HasDuplicatePounds(candInv.ICUBlocks) {
		diags = append(diags, fmt.Sprintf("duplicate # tokens in ICU plural/selectordinal branch (got %s)", icuparser.FormatICUBlocks(candInv.ICUBlocks)))
	}
	return diags
}

// placeholderCountDiag reports ICU placeholders and tags the candidate repeats or
// drops, compared branch by branch with the baseline.
func placeholderCountDiag(baseline, candidate string) string {
	mismatches, err := icuparser.PlaceholderCountMismatches(baseline, candidate, icuparser.InvariantOptions{})
	if err != nil || len(mismatches) == 0 {
		return ""
	}
	parts := make([]string, 0, len(mismatches))
	for _, mismatch := range mismatches {
		parts = append(parts, mismatch.String())
	}
	return fmt.Sprintf("placeholder count mismatch (%s; %s)", strings.Join(parts, "; "), segmentvalidate.PLACEHOLDER_COUNT_HINT)
}

// isMissingOrEmptyTarget reports missing target keys or empty target strings (after trim).
func isMissingOrEmptyTarget(sourceValue, targetValue string, hasTargetKey bool) bool {
	if !hasTargetKey {
		return true
	}
	return strings.TrimSpace(targetValue) == ""
}

// isSameAsSourceText reports when the target is present, non-empty, and equals the source (trimmed).
// Legitimate translations may match the source (brands, codes); use check severity or --exclude-check same_as_source to tune CI.
func isSameAsSourceText(sourceValue, targetValue string, hasTargetKey bool) bool {
	if !hasTargetKey {
		return false
	}
	if strings.TrimSpace(targetValue) == "" {
		return false
	}
	s, t := strings.TrimSpace(sourceValue), strings.TrimSpace(targetValue)
	return s != "" && s == t
}

func describeNotLocalized(_ string, _ string, hasTargetKey bool) string {
	if !hasTargetKey {
		return "target key is missing"
	}
	return "target value is empty"
}

func describeSameAsSource() string {
	return "target value matches source"
}

func describeEscapedCharMismatch(tokens []string) string {
	if len(tokens) == 0 {
		return "target introduces escaped characters that are not in the source"
	}
	return "target introduces escaped characters (" + strings.Join(tokens, ", ") + ") that are not in the source"
}

func sortCheckFindings(findings []checkFinding) {
	slices.SortFunc(findings, func(a, b checkFinding) int {
		if cmp := strings.Compare(a.Type, b.Type); cmp != 0 {
			return cmp
		}
		if cmp := strings.Compare(a.AnnotationFile, b.AnnotationFile); cmp != 0 {
			return cmp
		}
		if a.AnnotationLine != b.AnnotationLine {
			return a.AnnotationLine - b.AnnotationLine
		}
		if cmp := strings.Compare(a.Bucket, b.Bucket); cmp != 0 {
			return cmp
		}
		if cmp := strings.Compare(a.Locale, b.Locale); cmp != 0 {
			return cmp
		}
		if cmp := strings.Compare(a.SourceFile, b.SourceFile); cmp != 0 {
			return cmp
		}
		if cmp := strings.Compare(a.TargetFile, b.TargetFile); cmp != 0 {
			return cmp
		}
		return strings.Compare(a.Key, b.Key)
	})
}

func summarizeCheckFindings(findings []checkFinding) checkSummary {
	summary := checkSummary{
		ByCheck:    make(map[string]int),
		BySeverity: make(map[string]int),
		ByBucket:   make(map[string]int),
		ByLocale:   make(map[string]int),
	}
	for _, finding := range findings {
		summary.Total++
		summary.ByCheck[finding.Type]++
		summary.BySeverity[finding.Severity]++
		summary.ByBucket[finding.Bucket]++
		if finding.Locale != "" {
			summary.ByLocale[finding.Locale]++
		}
	}
	return summary
}

func renderCheckReport(report checkReport, format string) ([]byte, error) {
	var buf bytes.Buffer
	if err := writeCheckReport(&buf, report, format); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func writeCheckReport(w io.Writer, report checkReport, format string) error {
	switch format {
	case "text":
		return writeCheckText(w, report)
	case "json":
		payload, err := json.MarshalIndent(report, "", "  ")
		if err != nil {
			return fmt.Errorf("marshal json: %w", err)
		}
		if _, err := w.Write(append(payload, '\n')); err != nil {
			return fmt.Errorf("write json report: %w", err)
		}
		return nil
	case "stylish":
		return writeCheckStylish(w, report)
	default:
		return fmt.Errorf("unsupported output format %q", format)
	}
}

func writeCheckJSONReportFile(path string, report checkReport) error {
	payload, err := json.MarshalIndent(report, "", "  ")
	if err != nil {
		return fmt.Errorf("marshal json: %w", err)
	}
	payload = append(payload, '\n')
	if err := os.WriteFile(path, payload, 0o600); err != nil {
		return fmt.Errorf("write json report %q: %w", path, err)
	}
	return nil
}

type checkStylishStyles struct {
	file     lipgloss.Style
	lineNo   lipgloss.Style
	errSev   lipgloss.Style
	warnSev  lipgloss.Style
	rule     lipgloss.Style
	meta     lipgloss.Style
	okLine   lipgloss.Style
	probLine lipgloss.Style
	colors   bool
}

func newCheckStylishStyles(w io.Writer) checkStylishStyles {
	s := checkStylishStyles{}
	f, ok := w.(*os.File)
	if !ok {
		return s
	}
	if !isatty.IsTerminal(f.Fd()) && !isatty.IsCygwinTerminal(f.Fd()) {
		return s
	}
	s.colors = true
	s.file = lipgloss.NewStyle().Bold(true).Foreground(lipgloss.Color("252"))
	s.lineNo = lipgloss.NewStyle().Foreground(lipgloss.Color("244"))
	s.errSev = lipgloss.NewStyle().Foreground(lipgloss.Color("203")).Bold(true)
	s.warnSev = lipgloss.NewStyle().Foreground(lipgloss.Color("214")).Bold(true)
	s.rule = lipgloss.NewStyle().Foreground(lipgloss.Color("81"))
	s.meta = lipgloss.NewStyle().Foreground(lipgloss.Color("246"))
	s.okLine = lipgloss.NewStyle().Foreground(lipgloss.Color("78")).Bold(true)
	s.probLine = lipgloss.NewStyle().Bold(true).Foreground(lipgloss.Color("252"))
	return s
}

func (s checkStylishStyles) renderFile(path string) string {
	if !s.colors {
		return path
	}
	return s.file.Render(path)
}

func (s checkStylishStyles) renderLineNo(line int) string {
	text := fmt.Sprintf("%d:1", line)
	if !s.colors {
		return text
	}
	return s.lineNo.Render(text)
}

func (s checkStylishStyles) renderSeverity(sev string) string {
	text := fmt.Sprintf("%-7s", sev)
	if !s.colors {
		return text
	}
	switch sev {
	case checkSeverityError:
		return s.errSev.Render(text)
	case checkSeverityWarning:
		return s.warnSev.Render(text)
	default:
		return text
	}
}

func (s checkStylishStyles) renderRule(name string) string {
	if !s.colors {
		return name
	}
	return s.rule.Render(name)
}

func stylishPrimaryPath(f checkFinding) string {
	if f.AnnotationFile != "" {
		return f.AnnotationFile
	}
	return f.SourceFile
}

func stylishLine(f checkFinding) int {
	if f.AnnotationLine > 0 {
		return f.AnnotationLine
	}
	return 1
}

func stylishMetaSuffix(f checkFinding) string {
	path := stylishPrimaryPath(f)
	var parts []string
	if f.Bucket != "" {
		parts = append(parts, "bucket="+f.Bucket)
	}
	if f.Locale != "" {
		parts = append(parts, "locale="+f.Locale)
	}
	if f.Key != "" {
		parts = append(parts, "key="+f.Key)
	}
	if f.TargetFile != "" && f.TargetFile != path {
		parts = append(parts, "target="+f.TargetFile)
	}
	if f.Probability != nil {
		parts = append(parts, fmt.Sprintf("p=%.2f", *f.Probability))
	}
	return strings.Join(parts, " ")
}

func writeCheckStylish(w io.Writer, report checkReport) error {
	styles := newCheckStylishStyles(w)
	if report.Summary.Total == 0 {
		line := "✔ No problems."
		if styles.colors {
			line = styles.okLine.Render(line)
		}
		if _, err := fmt.Fprintln(w, line); err != nil {
			return fmt.Errorf("write stylish report: %w", err)
		}
		return nil
	}

	byFile := make(map[string][]checkFinding)
	for _, f := range report.Findings {
		p := stylishPrimaryPath(f)
		byFile[p] = append(byFile[p], f)
	}
	files := make([]string, 0, len(byFile))
	for p := range byFile {
		files = append(files, p)
	}
	slices.Sort(files)

	for _, file := range files {
		list := byFile[file]
		slices.SortFunc(list, func(a, b checkFinding) int {
			if la, lb := stylishLine(a), stylishLine(b); la != lb {
				return la - lb
			}
			if c := strings.Compare(a.Type, b.Type); c != 0 {
				return c
			}
			if c := strings.Compare(a.Locale, b.Locale); c != 0 {
				return c
			}
			if c := strings.Compare(a.Key, b.Key); c != 0 {
				return c
			}
			return strings.Compare(a.Message, b.Message)
		})

		if _, err := fmt.Fprintln(w, styles.renderFile(file)); err != nil {
			return fmt.Errorf("write stylish report: %w", err)
		}
		for _, f := range list {
			msg := f.Message
			if msg == "" {
				msg = "(no message)"
			}
			line := fmt.Sprintf(
				"  %s  %s  %s  %s",
				styles.renderLineNo(stylishLine(f)),
				styles.renderSeverity(f.Severity),
				styles.renderRule(f.Type),
				msg,
			)
			if meta := stylishMetaSuffix(f); meta != "" {
				if styles.colors {
					line += "  " + styles.meta.Render(meta)
				} else {
					line += "  " + meta
				}
			}
			if _, err := fmt.Fprintln(w, line); err != nil {
				return fmt.Errorf("write stylish report: %w", err)
			}
		}
		if _, err := fmt.Fprintln(w); err != nil {
			return fmt.Errorf("write stylish report: %w", err)
		}
	}

	return writeCheckStylishFooter(w, report.Summary, styles)
}

func writeCheckStylishFooter(w io.Writer, summary checkSummary, styles checkStylishStyles) error {
	errN := summary.BySeverity[checkSeverityError]
	warnN := summary.BySeverity[checkSeverityWarning]
	probWord := "problems"
	if summary.Total == 1 {
		probWord = "problem"
	}
	errWord := "errors"
	if errN == 1 {
		errWord = "error"
	}
	warnWord := "warnings"
	if warnN == 1 {
		warnWord = "warning"
	}
	line := fmt.Sprintf("✖ %d %s (%d %s, %d %s)", summary.Total, probWord, errN, errWord, warnN, warnWord)
	if styles.colors {
		line = styles.probLine.Render(line)
	}
	if _, err := fmt.Fprintln(w, line); err != nil {
		return fmt.Errorf("write stylish report: %w", err)
	}
	return nil
}

func writeCheckText(w io.Writer, report checkReport) error {
	if _, err := fmt.Fprintf(w, "Checks: %s\n", strings.Join(report.Checks, ", ")); err != nil {
		return fmt.Errorf("write text report: %w", err)
	}
	if report.Summary.Total == 0 {
		_, err := io.WriteString(w, "No findings.\n")
		return err
	}
	currentType := ""
	for _, finding := range report.Findings {
		if finding.Type != currentType {
			currentType = finding.Type
			if _, err := fmt.Fprintf(w, "\n[%s]\n", currentType); err != nil {
				return fmt.Errorf("write text report: %w", err)
			}
		}
		line := fmt.Sprintf("- bucket=%s locale=%s source=%s", finding.Bucket, finding.Locale, finding.SourceFile)
		if finding.TargetFile != "" {
			line += fmt.Sprintf(" target=%s", finding.TargetFile)
		}
		if finding.Key != "" {
			line += fmt.Sprintf(" key=%s", finding.Key)
		}
		if finding.Message != "" {
			line += fmt.Sprintf(" message=%q", finding.Message)
		}
		if finding.Probability != nil {
			line += fmt.Sprintf(" probability=%.3f", *finding.Probability)
		}
		if finding.Score != nil {
			line += fmt.Sprintf(" score=%.3f", *finding.Score)
		}
		if finding.AnnotationFile != "" {
			line += fmt.Sprintf(" annotation=%s:%d", finding.AnnotationFile, finding.AnnotationLine)
		}
		if _, err := fmt.Fprintln(w, line); err != nil {
			return fmt.Errorf("write text report: %w", err)
		}
	}
	if _, err := fmt.Fprintf(w, "\nSummary: total=%d\n", report.Summary.Total); err != nil {
		return fmt.Errorf("write text report: %w", err)
	}
	if err := writeCheckSummaryMap(w, "By check", report.Summary.ByCheck); err != nil {
		return err
	}
	if err := writeCheckSummaryMap(w, "By severity", report.Summary.BySeverity); err != nil {
		return err
	}
	if err := writeCheckSummaryMap(w, "By bucket", report.Summary.ByBucket); err != nil {
		return err
	}
	return writeCheckSummaryMap(w, "By locale", report.Summary.ByLocale)
}

func severityForCheck(name string) string {
	switch name {
	case checkOrphanedKey, checkWhitespaceOnly, checkSameAsSource, checkEscapedChar, checkUnreachablePlural:
		return checkSeverityWarning
	default:
		return checkSeverityError
	}
}

func writeCheckSummaryMap(w io.Writer, heading string, counts map[string]int) error {
	if _, err := fmt.Fprintf(w, "%s:\n", heading); err != nil {
		return fmt.Errorf("write summary heading: %w", err)
	}
	keys := make([]string, 0, len(counts))
	for key := range counts {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	for _, key := range keys {
		if _, err := fmt.Fprintf(w, "- %s=%d\n", key, counts[key]); err != nil {
			return fmt.Errorf("write summary item: %w", err)
		}
	}
	return nil
}
