package runsvc

import (
	"context"
	"fmt"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/lockfile"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/pathresolver"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/pseudo"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

// pseudoProfile names the profile of a pseudo-translation run. No provider is called.
const pseudoProfile = "pseudo"

// PseudoInput says which files a pseudo-translation run writes, and how.
type PseudoInput struct {
	ConfigPath string
	// Locale is the pseudo-locale to write; empty uses pseudo.Locale of the source locale.
	Locale      string
	Options     pseudo.Options
	Bucket      string
	SourcePaths []string
	DryRun      bool
	Workers     int
}

// PseudoReport is the result of a pseudo-translation run.
type PseudoReport struct {
	Locale string
	// Files are the files written, or that a dry run would write.
	Files []string
	// Strings counts the strings in Files.
	Strings int
	// SkippedImages are image sources, which have no text to change.
	SkippedImages []string
	Warnings      []string
}

// pseudoRun is the state of one pseudo-translation run.
type pseudoRun struct {
	locale string
	text   *pseudo.Translator

	mu sync.Mutex
	// targets are the files the run writes; true once written. Until then an earlier run's file
	// reads as missing, so strings that left the source don't stay in it.
	targets map[string]bool
	images  []string
}

// translate returns the pseudo-translation of a task's text, or the text itself when the file
// format could not take the changed one.
func (p *pseudoRun) translate(task Task) string {
	accepted, err := acceptTranslatedOutput(task, p.text.Translate(task.SourcePath, task.SourceText))
	if err != nil {
		return task.SourceText
	}
	return accepted
}

func (p *pseudoRun) skipImage(path string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !slices.Contains(p.images, path) {
		p.images = append(p.images, path)
	}
}

func (p *pseudoRun) isStale(path string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	written, ok := p.targets[filepath.Clean(path)]
	return ok && !written
}

func (p *pseudoRun) wrote(path string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.targets[filepath.Clean(path)] = true
}

// RunPseudo writes pseudo-translated files with the default service.
func RunPseudo(ctx context.Context, in PseudoInput) (PseudoReport, error) {
	return New().RunPseudo(ctx, in)
}

// RunPseudo writes a pseudo-translation of every source file in the config, where the config
// puts translations. It calls no provider, and neither reads nor writes the lockfile.
func (s *Service) RunPseudo(ctx context.Context, in PseudoInput) (PseudoReport, error) {
	if err := in.Options.Validate(); err != nil {
		return PseudoReport{}, err
	}
	loaded, err := s.loadConfig(in.ConfigPath)
	if err != nil {
		return PseudoReport{}, fmt.Errorf("load config: %w", err)
	}
	locale := strings.TrimSpace(in.Locale)
	if locale == "" {
		locale = pseudo.Locale(loaded.Locales.Source)
	}
	cfg, err := pseudoConfig(loaded, locale)
	if err != nil {
		return PseudoReport{}, err
	}

	run := *s
	run.pseudo = &pseudoRun{locale: locale, text: pseudo.New(in.Options), targets: map[string]bool{}}
	run.loadConfig = func(string) (*config.I18NConfig, error) { return cfg, nil }
	run.loadLock = func(string) (*lockfile.File, error) { return &lockfile.File{}, nil }
	run.saveLock = func(string, lockfile.File) error { return nil }
	report, err := run.run(ctx, Input{
		ConfigPath:       in.ConfigPath,
		DryRun:           in.DryRun,
		Workers:          in.Workers,
		Bucket:           in.Bucket,
		SourcePaths:      in.SourcePaths,
		TargetLocales:    []string{locale},
		ReportJSONDetail: ReportJSONDetailSummary,
	})
	result := PseudoReport{
		Locale:        locale,
		Files:         slices.Sorted(maps.Keys(run.pseudo.targets)),
		Strings:       report.PlannedTotal,
		SkippedImages: run.pseudo.images,
		Warnings:      report.Warnings,
	}
	if err != nil {
		return result, err
	}
	if report.Failed > 0 {
		failure := report.Failures[0]
		return result, fmt.Errorf("could not pseudo-translate %d string(s), such as %q in %s: %s", report.Failed, failure.EntryKey, failure.TargetPath, failure.Reason)
	}
	return result, nil
}

// pseudoConfig is cfg with the pseudo-locale as a further target and one group that sends every
// bucket to it. The other targets stay, so their folders are still not read as sources.
func pseudoConfig(cfg *config.I18NConfig, locale string) (*config.I18NConfig, error) {
	if err := config.ValidateLocaleMappingCode(locale); err != nil {
		return nil, fmt.Errorf("invalid pseudo-locale %q: %w", locale, err)
	}
	if locale == cfg.Locales.Source || slices.Contains(cfg.Locales.Targets, locale) {
		return nil, fmt.Errorf("locale %q is in the config, so pseudo-translation would overwrite its files; choose another with --locale", locale)
	}

	out := *cfg
	out.Locales.Targets = append(slices.Clone(cfg.Locales.Targets), locale)
	out.Buckets = make(map[string]config.BucketConfig, len(cfg.Buckets))
	for name, bucket := range cfg.Buckets {
		// Without segmentation, a string of several sentences gets one pair of brackets.
		bucket.Files = slices.Clone(bucket.Files)
		for i := range bucket.Files {
			bucket.Files[i].SRX = ""
		}
		out.Buckets[name] = bucket
	}
	out.Groups = map[string]config.GroupConfig{
		pseudoProfile: {Targets: []string{locale}, Buckets: slices.Sorted(maps.Keys(cfg.Buckets))},
	}
	out.LLM = config.LLMConfig{Profiles: map[string]config.LLMProfile{
		"default": {Provider: pseudoProfile, Model: pseudoProfile},
	}}
	out.Translation = nil
	out.MT = nil
	out.Cache = config.CacheConfig{}
	return &out, nil
}

// checkPseudoTarget records a file the run writes. It refuses a path that is also the source's
// or a real language's, as when the pattern has no locale token.
func (s *Service) checkPseudoTarget(cfg *config.I18NConfig, file config.BucketFileMapping, sourcePattern, sourcePath, targetPath string) error {
	clean := filepath.Clean(targetPath)
	if clean == filepath.Clean(sourcePath) {
		return fmt.Errorf("pseudo-translation of %q would overwrite the source file: its target path has no locale in it", sourcePath)
	}
	for _, target := range cfg.Locales.Targets {
		if target == s.pseudo.locale {
			continue
		}
		pattern := pathresolver.ResolveTargetPathMapped(file.To, cfg.Locales.Source, target, cfg.Locales.Mapping)
		path, err := s.resolveProjectTargetPath(sourcePattern, pattern, sourcePath)
		if err != nil {
			return fmt.Errorf("planning tasks: resolve target path for source %q: %w", sourcePath, err)
		}
		if filepath.Clean(path) == clean {
			return fmt.Errorf("pseudo-translation of %q would overwrite the %q translation at %q; choose another locale with --locale", sourcePath, target, targetPath)
		}
	}
	s.pseudo.mu.Lock()
	defer s.pseudo.mu.Unlock()
	s.pseudo.targets[clean] = false
	return nil
}
