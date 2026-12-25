package runsvc

import (
	"context"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"time"
	"unsafe"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/atomicfile"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/lockfile"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/pathresolver"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/entrysplit"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

const (
	tokenSource = "{{source}}"
	tokenTarget = "{{target}}"
	tokenInput  = "{{input}}"
)

type Input struct {
	ConfigPath    string
	Bucket        string
	Group         string
	TargetLocales []string
	SourcePaths   []string
	DryRun        bool
	Force         bool
	Prune         bool
	PruneLimit    int
	PruneForce    bool
	// KeepCompletedOnFailure leaves successful lock entries in place when a
	// sibling key in the same target fails. The default rolls those entries
	// back so the next run retries the whole target. A failed target file
	// write still rolls back this run's entries for every target that was
	// not written.
	KeepCompletedOnFailure bool
	// MaxTranslations caps how many executable tasks run in this session after lock
	// filtering and prefill. 0 means unlimited. Deferred tasks remain unlocked so a
	// later run without --force can continue.
	MaxTranslations           int
	LockPath                  string
	Workers                   int
	ExperimentalContextMemory bool
	ContextMemoryScope        string
	ContextMemoryMaxChars     int
	OnEvent                   func(Event)
	FixTargets                []FixTarget
	FixMarkdownScopes         []FixMarkdownScope
	// ReportJSONDetail controls --output JSON shape: summary (aggregate-only) or full (complete report).
	// The CLI defaults to summary; an empty value normalizes to full for backward compatibility with
	// library callers that omit the field. Run applies NormalizeReportJSONDetail again (idempotent).
	ReportJSONDetail string
	// SRX overrides buckets.*.files[].srx for this invocation. Accepts a built-in
	// template name (default, html, markdown) or a project-relative SRX 2.0 file.
	SRX string
	// PrefilledEntries is the legacy flat map keyed by entry id. Requires PrefilledTargetPath.
	PrefilledEntries map[string]string
	// PrefilledByLocale is locale -> entry id -> value. Mutually exclusive with PrefilledEntries.
	// Target paths are resolved from planned tasks; PrefilledTargetPath must be empty.
	PrefilledByLocale   map[string]map[string]string
	PrefilledTargetPath string
	// ExamplesByLocale is locale -> entry id -> approved translations of similar strings, which the
	// model sees with the string. They are not part of the lock state: new examples alone do not
	// translate a string again.
	ExamplesByLocale map[string]map[string][]promptctx.TranslationExample
	// CollectEntries fills Report.Entries with the --output-entries result.
	CollectEntries bool
}

// FixTarget selects a subset of planned translation tasks when non-empty.
type FixTarget struct {
	SourcePath   string
	TargetPath   string
	TargetLocale string
	EntryKey     string
}

// FixMarkdownScope requests all translation tasks for one MD/MDX source/target/locale (e.g. AST parity fix).
type FixMarkdownScope struct {
	SourcePath   string
	TargetPath   string
	TargetLocale string
}

func fixTargetMatchKey(sourcePath, targetPath, targetLocale, entryKey string) string {
	return strings.Join([]string{
		filepath.Clean(sourcePath),
		filepath.Clean(targetPath),
		strings.TrimSpace(targetLocale),
		strings.TrimSpace(entryKey),
	}, "\x00")
}

func fixMarkdownScopeKey(sourcePath, targetPath, targetLocale string) string {
	return strings.Join([]string{
		filepath.Clean(sourcePath),
		filepath.Clean(targetPath),
		strings.TrimSpace(targetLocale),
	}, "\x00")
}

const (
	defaultPruneLimit         = 100
	defaultContextMemoryChars = 1200
	ContextMemoryScopeFile    = "file"
	ContextMemoryScopeBucket  = "bucket"
	ContextMemoryScopeGroup   = "group"
)

type EventKind string

const (
	EventPhase         EventKind = "phase"
	EventPlanned       EventKind = "planned"
	EventContextMemory EventKind = "context_memory"
	EventTaskStart     EventKind = "task_start"
	EventTaskDone      EventKind = "task_done"
	EventPersisted     EventKind = "persisted"
	EventCompleted     EventKind = "completed"
)

const (
	ContextMemoryStateProgress = "progress"
	ContextMemoryStateStart    = "start"
	ContextMemoryStateDone     = "done"
)

const (
	PhasePlanning         = "planning"
	PhaseScanningPrune    = "scanning_prune"
	PhaseContextMemory    = "building_context_memory"
	PhaseExecuting        = "executing"
	PhaseFinalizingOutput = "finalizing_output"
)

type Event struct {
	Kind                     EventKind `json:"kind"`
	Phase                    string    `json:"phase,omitempty"`
	PlannedTotal             int       `json:"plannedTotal,omitempty"`
	SkippedByLock            int       `json:"skippedByLock,omitempty"`
	ExecutableTotal          int       `json:"executableTotal,omitempty"`
	DeferredByLimit          int       `json:"deferredByLimit,omitempty"`
	Succeeded                int       `json:"succeeded,omitempty"`
	Failed                   int       `json:"failed,omitempty"`
	PersistedToLock          int       `json:"persistedToLock,omitempty"`
	PruneCandidates          int       `json:"pruneCandidates,omitempty"`
	PruneApplied             int       `json:"pruneApplied,omitempty"`
	PromptTokens             int       `json:"promptTokens,omitempty"`
	CompletionTokens         int       `json:"completionTokens,omitempty"`
	TotalTokens              int       `json:"totalTokens,omitempty"`
	InputTokens              int       `json:"inputTokens,omitempty"`
	OutputTokens             int       `json:"outputTokens,omitempty"`
	CachedInputTokens        int       `json:"cachedInputTokens,omitempty"`
	CacheWriteInputTokens    int       `json:"cacheWriteInputTokens,omitempty"`
	ReasoningTokens          int       `json:"reasoningTokens,omitempty"`
	TextInputTokens          int       `json:"textInputTokens,omitempty"`
	ImageInputTokens         int       `json:"imageInputTokens,omitempty"`
	AudioInputTokens         int       `json:"audioInputTokens,omitempty"`
	TextOutputTokens         int       `json:"textOutputTokens,omitempty"`
	ImageOutputTokens        int       `json:"imageOutputTokens,omitempty"`
	AudioOutputTokens        int       `json:"audioOutputTokens,omitempty"`
	ToolInputTokens          int       `json:"toolInputTokens,omitempty"`
	AcceptedPredictionTokens int       `json:"acceptedPredictionTokens,omitempty"`
	RejectedPredictionTokens int       `json:"rejectedPredictionTokens,omitempty"`
	TaskSucceeded            bool      `json:"taskSucceeded,omitempty"`
	TargetPath               string    `json:"targetPath,omitempty"`
	EntryKey                 string    `json:"entryKey,omitempty"`
	FailureReason            string    `json:"failureReason,omitempty"`
	Message                  string    `json:"message,omitempty"`
	ContextMemoryTotal       int       `json:"contextMemoryTotal,omitempty"`
	ContextMemoryProcessed   int       `json:"contextMemoryProcessed,omitempty"`
	ContextMemoryFallbacks   int       `json:"contextMemoryFallbacks,omitempty"`
	ContextMemoryState       string    `json:"contextMemoryState,omitempty"`
	TranslationType          string    `json:"translationType,omitempty"`
	SourceChars              int64     `json:"sourceChars,omitempty"`
	TranslatedChars          int64     `json:"translatedChars,omitempty"`
	RequestCount             int       `json:"requestCount,omitempty"`
	DurationMillis           int64     `json:"durationMs,omitempty"`
}

type Task struct {
	Kind            string `json:"kind,omitempty"`
	SourceLocale    string `json:"sourceLocale"`
	TargetLocale    string `json:"targetLocale"`
	SourcePath      string `json:"sourcePath"`
	TargetPath      string `json:"targetPath"`
	EntryKey        string `json:"entryKey"`
	SourceText      string `json:"sourceText"`
	ProfileName     string `json:"profileName"`
	Provider        string `json:"provider"`
	Model           string `json:"model"`
	TranslationType string `json:"translationType,omitempty"`
	CopyFrom        string `json:"copyFrom,omitempty"`
	SystemPrompt    string `json:"systemPrompt,omitempty"`
	UserPrompt      string `json:"userPrompt,omitempty"`
	LegacyPrompt    bool   `json:"-"`
	// Prompt*Template are profile templates; SystemPrompt/UserPrompt are rendered lazily for memory.
	PromptLegacyTemplate string `json:"-"`
	PromptSystemTemplate string `json:"-"`
	PromptUserTemplate   string `json:"-"`
	// ContextProvider/ContextModel are pre-resolved during planning.
	// They always contain the provider/model used for context-memory generation.
	ContextProvider string `json:"-"`
	ContextModel    string `json:"-"`
	GroupName       string `json:"-"`
	BucketName      string `json:"-"`
	ContextKey      string `json:"-"`
	ContextMemory   string `json:"-"`
	SourceContext   string `json:"-"`
	ParserMode      string `json:"-"`
	PromptVersion   string `json:"-"`
	OutputFormat    string `json:"-"`
	SRXSpec         string `json:"-"`
	// ImportSettings is the mapping's import filter file; the source was read through it.
	ImportSettings string `json:"-"`
	SRXFingerprint string `json:"-"`
	// Examples are approved translations of similar strings to show the model.
	Examples []promptctx.TranslationExample `json:"-"`

	sourceTextHash           string
	sourceContextFingerprint string
	sourceFingerprint        string
	sourceImage              []byte
	// markdownLiterals maps the Markdown placeholder tokens of the source document to their
	// markup, so a translation's link placeholders can be checked the way the renderer pairs them.
	markdownLiterals   map[string]string
	copyFromTargetPath string
}

type Failure struct {
	TargetPath      string `json:"targetPath"`
	TargetLocale    string `json:"targetLocale,omitempty"`
	EntryKey        string `json:"entryKey"`
	Reason          string `json:"reason"`
	TranslationType string `json:"translationType,omitempty"`
	Code            string `json:"code,omitempty"`
	// resultCode is the --output-entries error code (see EntryError*).
	resultCode string
	// resultReason is why within resultCode (see failureResultReason).
	resultReason string
}

type TokenUsage struct {
	InputTokens  int `json:"inputTokens"`
	OutputTokens int `json:"outputTokens"`
	TotalTokens  int `json:"totalTokens"`

	// PromptTokens and CompletionTokens are compatibility aliases for JSON and
	// terminal consumers that still use the OpenAI Chat Completions names.
	PromptTokens     int `json:"promptTokens"`
	CompletionTokens int `json:"completionTokens"`

	CachedInputTokens        int             `json:"cachedInputTokens,omitempty"`
	CacheWriteInputTokens    int             `json:"cacheWriteInputTokens,omitempty"`
	ReasoningTokens          int             `json:"reasoningTokens,omitempty"`
	TextInputTokens          int             `json:"textInputTokens,omitempty"`
	ImageInputTokens         int             `json:"imageInputTokens,omitempty"`
	AudioInputTokens         int             `json:"audioInputTokens,omitempty"`
	TextOutputTokens         int             `json:"textOutputTokens,omitempty"`
	ImageOutputTokens        int             `json:"imageOutputTokens,omitempty"`
	AudioOutputTokens        int             `json:"audioOutputTokens,omitempty"`
	ToolInputTokens          int             `json:"toolInputTokens,omitempty"`
	AcceptedPredictionTokens int             `json:"acceptedPredictionTokens,omitempty"`
	RejectedPredictionTokens int             `json:"rejectedPredictionTokens,omitempty"`
	RawProviderUsage         json.RawMessage `json:"rawProviderUsage,omitempty"`
}

// NormalizeTokenUsage fills canonical token fields and compatibility aliases.
func NormalizeTokenUsage(u TokenUsage) TokenUsage {
	if u.InputTokens == 0 && u.PromptTokens != 0 {
		u.InputTokens = u.PromptTokens
	}
	if u.OutputTokens == 0 && u.CompletionTokens != 0 {
		u.OutputTokens = u.CompletionTokens
	}
	if u.PromptTokens == 0 && u.InputTokens != 0 {
		u.PromptTokens = u.InputTokens
	}
	if u.CompletionTokens == 0 && u.OutputTokens != 0 {
		u.CompletionTokens = u.OutputTokens
	}
	if u.TotalTokens == 0 {
		u.TotalTokens = u.InputTokens + u.OutputTokens
	}
	return u
}

func tokenUsageWithoutRaw(u TokenUsage) TokenUsage {
	u.RawProviderUsage = nil
	return u
}

// RequestCount and DurationMillis are aggregate-only because MT requests
// may contain multiple tasks.
type MTUsage struct {
	SourceChars     int64 `json:"sourceChars,omitempty"`
	TranslatedChars int64 `json:"translatedChars,omitempty"`
	RequestCount    int   `json:"requestCount,omitempty"`
	DurationMillis  int64 `json:"durationMs,omitempty"`
}

type MTProfileUsage struct {
	Provider string `json:"provider,omitempty"`
	MTUsage
}

func addMTUsage(current MTUsage, delta MTUsage) MTUsage {
	current.SourceChars += delta.SourceChars
	current.TranslatedChars += delta.TranslatedChars
	current.RequestCount += delta.RequestCount
	current.DurationMillis += delta.DurationMillis
	return current
}

type BatchUsage struct {
	TargetLocale    string `json:"targetLocale"`
	TargetPath      string `json:"targetPath"`
	EntryKey        string `json:"entryKey"`
	TranslationType string `json:"translationType,omitempty"`
	TokenUsage
	MTUsage
}

type Report struct {
	GeneratedAt     time.Time `json:"generatedAt"`
	ConfigPath      string    `json:"configPath,omitempty"`
	PlannedTotal    int       `json:"plannedTotal"`
	SkippedByLock   int       `json:"skippedByLock"`
	ExecutableTotal int       `json:"executableTotal"`
	// DeferredByLimit is the number of executable tasks left for a later session
	// because MaxTranslations capped this run.
	DeferredByLimit int `json:"deferredByLimit"`
	Succeeded       int `json:"succeeded"`
	Failed          int `json:"failed"`
	PersistedToLock int `json:"persistedToLock"`
	TokenUsage
	LocaleUsage map[string]TokenUsage `json:"localeUsage,omitempty"`
	MTUsage
	LocaleMTUsage               map[string]MTUsage        `json:"localeMTUsage,omitempty"`
	MTUsageByProfile            map[string]MTProfileUsage `json:"mtUsageByProfile,omitempty"`
	Batches                     []BatchUsage              `json:"batches,omitempty"`
	Failures                    []Failure                 `json:"failures,omitempty"`
	Executable                  []Task                    `json:"executable,omitempty"`
	Skipped                     []Task                    `json:"skipped,omitempty"`
	PruneCandidates             []PruneCandidate          `json:"pruneCandidates,omitempty"`
	PruneApplied                int                       `json:"pruneApplied"`
	ContextMemoryEnabled        bool                      `json:"contextMemoryEnabled,omitempty"`
	ContextMemoryScope          string                    `json:"contextMemoryScope,omitempty"`
	ContextMemoryGenerated      int                       `json:"contextMemoryGenerated,omitempty"`
	ContextMemoryFallbackGroups int                       `json:"contextMemoryFallbackGroups,omitempty"`
	Warnings                    []string                  `json:"warnings,omitempty"`
	// Entries is the per-string result, set when Input.CollectEntries is true. It is written
	// to its own file (--output-entries), never into the report JSON.
	Entries *EntriesResult `json:"-"`
}

type PruneCandidate struct {
	TargetPath string `json:"targetPath"`
	EntryKey   string `json:"entryKey"`
}

type Service struct {
	loadConfig func(path string) (*config.I18NConfig, error)
	loadLock   func(path string) (*lockfile.File, error)
	saveLock   func(path string, f lockfile.File) error
	readFile   func(path string) ([]byte, error)
	writeFile  func(path string, content []byte) error
	translate  func(ctx context.Context, req translator.Request) (string, error)
	editImage  func(ctx context.Context, req translator.ImageEditRequest) ([]byte, error)
	newParser  func() *translationfileparser.Strategy
	now        func() time.Time
	numCPU     func() int

	enforceProjectPaths bool
	projectRoot         string

	lockPersistBatchSize     int
	lockPersistFlushInterval time.Duration

	srxOverride string
	srxDocs     map[string]*compiledSRX

	// results records this run's outcomes. Run sets it; nil outside a run.
	results *runResults

	importOptions map[string]translationfileparser.ImportOptions

	// pseudo is set in a pseudo-translation run (RunPseudo).
	pseudo *pseudoRun
}

type compiledSRX struct {
	doc         *srx.Document
	fingerprint string
}

func New() *Service {
	return &Service{
		loadConfig: config.LoadForCLI,
		loadLock:   lockfile.Load,
		saveLock:   lockfile.Save,
		readFile:   os.ReadFile,
		writeFile: func(path string, content []byte) error {
			return atomicfile.WriteFile(path, content, atomicfile.Options{CreateDirs: true})
		},
		translate: translator.Translate,
		editImage: translator.EditImage,
		newParser: translationfileparser.NewDefaultStrategy,
		now:       func() time.Time { return time.Now().UTC() },
		numCPU:    runtime.NumCPU,

		lockPersistBatchSize:     lockPersistBatchSize,
		lockPersistFlushInterval: lockPersistFlushInterval,
	}
}

func Run(ctx context.Context, in Input) (Report, error) {
	return New().Run(ctx, in)
}

func (s *Service) planTasks(cfg *config.I18NConfig, onlyBucket, onlyGroup string, onlyTargetLocales, onlySourcePaths []string, fixTargets []FixTarget, fixMarkdownScopes []FixMarkdownScope) ([]Task, []string, error) {
	parser := s.newParser()
	sourceCache := map[string]plannedSourceSnapshot{}
	resolvedSourcesCache := map[string][]string{}
	groups := sortedGroupNames(cfg.Groups)
	buckets := sortedBucketNames(cfg.Buckets)
	filteredBucket := strings.TrimSpace(onlyBucket)
	filteredGroup := strings.TrimSpace(onlyGroup)
	filteredTargets, err := normalizeTargetLocales(onlyTargetLocales)
	if err != nil {
		return nil, nil, fmt.Errorf("planning tasks: %w", err)
	}
	_, filteredSourceOriginals, err := s.expandSourcePathFilters(onlySourcePaths)
	if err != nil {
		return nil, nil, fmt.Errorf("planning tasks: %w", err)
	}
	matchedSourceOriginals := make(map[string]struct{}, len(filteredSourceOriginals))
	if filteredBucket != "" {
		if _, ok := cfg.Buckets[filteredBucket]; !ok {
			return nil, nil, fmt.Errorf("planning tasks: unknown bucket %q", filteredBucket)
		}
	}
	if filteredGroup != "" {
		if _, ok := cfg.Groups[filteredGroup]; !ok {
			return nil, nil, fmt.Errorf("planning tasks: unknown group %q", filteredGroup)
		}
	}
	if len(filteredTargets) > 0 {
		targetSet := make(map[string]struct{}, len(cfg.Locales.Targets))
		for _, target := range cfg.Locales.Targets {
			targetSet[target] = struct{}{}
		}
		for _, target := range filteredTargets {
			if _, ok := targetSet[target]; !ok {
				return nil, nil, fmt.Errorf("planning tasks: unknown target locale %q", target)
			}
		}
	}

	var fixSet map[string]struct{}
	var matchedFix map[string]struct{}
	if len(fixTargets) > 0 {
		fixSet = make(map[string]struct{}, len(fixTargets))
		for _, ft := range fixTargets {
			fixSet[fixTargetMatchKey(ft.SourcePath, ft.TargetPath, ft.TargetLocale, ft.EntryKey)] = struct{}{}
		}
		matchedFix = make(map[string]struct{}, len(fixSet))
	}

	var markdownScopeSet map[string]struct{}
	var matchedMarkdownScopes map[string]struct{}
	if len(fixMarkdownScopes) > 0 {
		markdownScopeSet = make(map[string]struct{}, len(fixMarkdownScopes))
		for _, ms := range fixMarkdownScopes {
			markdownScopeSet[fixMarkdownScopeKey(ms.SourcePath, ms.TargetPath, ms.TargetLocale)] = struct{}{}
		}
		matchedMarkdownScopes = make(map[string]struct{}, len(markdownScopeSet))
	}

	filterFixes := len(fixSet) > 0 || len(markdownScopeSet) > 0

	tasks := make([]Task, 0)
	var planWarnings []string

	for _, groupName := range groups {
		if filteredGroup != "" && groupName != filteredGroup {
			continue
		}
		group := cfg.Groups[groupName]
		selection, err := resolveTranslation(cfg, groupName)
		if err != nil {
			return nil, nil, err
		}
		profileName := selection.ProfileName

		var contextProvider, contextModel, promptVersion string
		if selection.Type == config.TranslationTypeLLM {
			contextProvider, contextModel = resolveContextMemoryModel(selection.LLMProfile, cfg.LLM.ContextMemory)
			promptVersion = resolvePromptVersion(selection.LLMProfile)
		}

		targets := group.Targets
		if len(targets) == 0 {
			targets = append([]string(nil), cfg.Locales.Targets...)
		}
		if len(filteredTargets) > 0 {
			targets = intersectLocales(targets, filteredTargets)
			if len(targets) == 0 {
				continue
			}
		}
		slices.Sort(targets)

		selectedBuckets := group.Buckets
		if len(selectedBuckets) == 0 {
			selectedBuckets = append([]string(nil), buckets...)
		}

		for _, bucketName := range selectedBuckets {
			if filteredBucket != "" && bucketName != filteredBucket {
				continue
			}
			bucket, ok := cfg.Buckets[bucketName]
			if !ok {
				return nil, nil, fmt.Errorf("planning tasks: group %q references unknown bucket %q", groupName, bucketName)
			}

			for _, file := range bucket.Files {
				sourcePattern := pathresolver.ResolveSourcePath(file.From, cfg.Locales.Source)
				sources, ok := resolvedSourcesCache[sourcePattern]
				if !ok {
					sources, err = s.resolveProjectSourcePaths(sourcePattern)
					if err != nil {
						return nil, nil, fmt.Errorf("planning tasks: resolve source paths for %q: %w", sourcePattern, err)
					}
					resolvedSourcesCache[sourcePattern] = sources
				}
				if len(sources) == 0 {
					return nil, nil, fmt.Errorf("planning tasks: source pattern %q matched no files", sourcePattern)
				}

				for _, sourcePath := range sources {
					if len(filteredSourceOriginals) > 0 && !sourcePathMatchesAnyFilter(s.projectRoot, filteredSourceOriginals, sourcePath) {
						continue
					}
					if shouldIgnoreSourcePath(sourcePath, s.projectRoot, pathresolver.LocaleDirNames(cfg.Locales.Targets, cfg.Locales.Mapping)) {
						continue
					}
					if len(filteredSourceOriginals) > 0 {
						for _, original := range filteredSourceOriginals {
							if sourcePathMatchesFilter(s.projectRoot, original, sourcePath) {
								matchedSourceOriginals[original] = struct{}{}
							}
						}
					}
					if err := s.validateProjectPath(sourcePath); err != nil {
						return nil, nil, fmt.Errorf("planning tasks: source path %q: %w", sourcePath, err)
					}
					if isSupportedImagePath(sourcePath) {
						if s.pseudo != nil {
							s.pseudo.skipImage(sourcePath)
							continue
						}
						sourceContent, err := s.readProjectFile(sourcePath)
						if err != nil {
							if os.IsNotExist(err) {
								return nil, nil, fmt.Errorf("planning tasks: source file %q does not exist", sourcePath)
							}
							return nil, nil, fmt.Errorf("planning tasks: read source image %q: %w", sourcePath, err)
						}
						sourceFingerprint := imageLockSourceHash(sourceContent)
						if !filterFixes && cap(tasks)-len(tasks) < len(targets) {
							tasks = slices.Grow(tasks, len(targets))
						}
						for _, target := range targets {
							resolvedTargetPattern := pathresolver.ResolveTargetPathMapped(file.To, cfg.Locales.Source, target, cfg.Locales.Mapping)
							targetPath, err := s.resolveProjectTargetPath(sourcePattern, resolvedTargetPattern, sourcePath)
							if err != nil {
								return nil, nil, fmt.Errorf("planning tasks: resolve target path for source %q: %w", sourcePath, err)
							}
							if err := s.validateProjectPath(targetPath); err != nil {
								return nil, nil, fmt.Errorf("planning tasks: target path %q: %w", targetPath, err)
							}
							outputFormat, err := imageOutputFormat(targetPath)
							if err != nil {
								return nil, nil, fmt.Errorf("planning tasks: image target %q: %w", targetPath, err)
							}
							_, isCopy := cfg.Locales.CopyOrigin(target)
							if !isCopy {
								if selection.Type != config.TranslationTypeLLM {
									return nil, nil, fmt.Errorf("planning tasks: image source %q in group %q is routed to translation type %q; image localization is only supported with type %q", sourcePath, groupName, selection.Type, config.TranslationTypeLLM)
								}
								if strings.ToLower(strings.TrimSpace(selection.LLMProfile.Provider)) != translator.ProviderOpenAI {
									return nil, nil, fmt.Errorf("planning tasks: image source %q uses profile %q with provider %q; image localization is only supported with provider %q", sourcePath, profileName, selection.LLMProfile.Provider, translator.ProviderOpenAI)
								}
							}
							task := Task{
								Kind:              taskKindImage,
								SourceLocale:      cfg.Locales.Source,
								TargetLocale:      target,
								SourcePath:        sourcePath,
								TargetPath:        targetPath,
								EntryKey:          imageEntryKey,
								SourceText:        sourcePath,
								ProfileName:       profileName,
								Provider:          translator.ProviderOpenAI,
								Model:             translator.OpenAIImageModel,
								TranslationType:   config.TranslationTypeLLM,
								ContextProvider:   contextProvider,
								ContextModel:      contextModel,
								GroupName:         groupName,
								BucketName:        bucketName,
								ParserMode:        taskKindImage,
								PromptVersion:     imagePromptVersion,
								OutputFormat:      outputFormat,
								sourceFingerprint: sourceFingerprint,
								sourceImage:       sourceContent,
							}
							if err := s.assignLocaleCopy(cfg, &task, file, sourcePattern, sourcePath); err != nil {
								return nil, nil, err
							}
							precomputeStableTaskCacheFields(&task)
							if filterFixes {
								if len(fixSet) == 0 {
									continue
								}
								mk := fixTargetMatchKey(task.SourcePath, task.TargetPath, task.TargetLocale, task.EntryKey)
								if _, ok := fixSet[mk]; ok {
									matchedFix[mk] = struct{}{}
								} else {
									continue
								}
							}
							tasks = append(tasks, task)
						}
						continue
					}
					importSettings := strings.TrimSpace(file.ImportSettings)
					importOptions, err := s.loadImportOptions(importSettings)
					if err != nil {
						return nil, nil, fmt.Errorf("planning tasks: %w", err)
					}
					snapshot, err := s.loadSourceEntriesCached(parser, sourceCache, sourcePath, cfg.Locales.Source, importSettings, importOptions)
					if err != nil {
						return nil, nil, err
					}
					sourceEntries := snapshot.entries
					sourceContextByKey := snapshot.entryContext
					parserMode := snapshot.parserMode
					srxSpec := resolveMappingSRXSpec(s.srxOverride, file.SRX)
					var srxFingerprint string
					if srxSpec != "" {
						doc, fingerprint, compileErr := s.compileSRX(srxSpec)
						if compileErr != nil {
							return nil, nil, fmt.Errorf("planning tasks: %w", compileErr)
						}
						var srxWarnings []string
						var applyErr error
						sourceEntries, sourceContextByKey, srxWarnings, applyErr = applySRXToEntries(doc, sourcePath, parserMode, cfg.Locales.Source, sourceEntries, sourceContextByKey, snapshot.markdownLiterals)
						if applyErr != nil {
							return nil, nil, fmt.Errorf("planning tasks: %w", applyErr)
						}
						planWarnings = append(planWarnings, srxWarnings...)
						srxFingerprint = fingerprint
					}
					keys := sortedEntryKeys(sourceEntries)

					// Fix runs keep only a small matching subset after filterFixes;
					// skip bulk reservation so large catalogs do not OOM.
					if !filterFixes {
						expectedNewTasks := len(keys) * len(targets)
						if cap(tasks)-len(tasks) < expectedNewTasks {
							tasks = slices.Grow(tasks, expectedNewTasks)
						}
					}

					for _, target := range targets {
						resolvedTargetPattern := pathresolver.ResolveTargetPathMapped(file.To, cfg.Locales.Source, target, cfg.Locales.Mapping)
						targetPath, err := s.resolveProjectTargetPath(sourcePattern, resolvedTargetPattern, sourcePath)
						if err != nil {
							return nil, nil, fmt.Errorf("planning tasks: resolve target path for source %q: %w", sourcePath, err)
						}
						if err := s.validateProjectPath(targetPath); err != nil {
							return nil, nil, fmt.Errorf("planning tasks: target path %q: %w", targetPath, err)
						}
						if s.pseudo != nil {
							if err := s.checkPseudoTarget(cfg, file, sourcePattern, sourcePath, targetPath); err != nil {
								return nil, nil, err
							}
						}
						for _, key := range keys {
							sourceText := sourceEntries[key]
							if strings.TrimSpace(sourceText) == "" {
								continue
							}
							task := Task{
								SourceLocale:             cfg.Locales.Source,
								TargetLocale:             target,
								SourcePath:               sourcePath,
								TargetPath:               targetPath,
								EntryKey:                 key,
								SourceText:               sourceText,
								ProfileName:              profileName,
								TranslationType:          selection.Type,
								SourceContext:            sourceContextByKey[key],
								ContextProvider:          contextProvider,
								ContextModel:             contextModel,
								GroupName:                groupName,
								BucketName:               bucketName,
								ParserMode:               parserMode,
								PromptVersion:            promptVersion,
								sourceTextHash:           snapshot.sourceTextHashes[key],
								sourceContextFingerprint: snapshot.sourceContextFingerprints[key],
								markdownLiterals:         snapshot.markdownLiterals,
								SRXSpec:                  srxSpec,
								SRXFingerprint:           srxFingerprint,
								ImportSettings:           importSettings,
							}

							switch selection.Type {
							case config.TranslationTypeLLM:
								legacyRendered := renderPrompt(selection.LLMProfile.Prompt, cfg.Locales.Source, target, sourceText)
								legacyPromptUsed := strings.TrimSpace(legacyRendered) != "" && strings.TrimSpace(selection.LLMProfile.SystemPrompt) == "" && strings.TrimSpace(selection.LLMProfile.UserPrompt) == ""
								task.Provider = selection.LLMProfile.Provider
								task.Model = selection.LLMProfile.Model
								task.LegacyPrompt = legacyPromptUsed
								task.PromptLegacyTemplate = selection.LLMProfile.Prompt
								task.PromptSystemTemplate = selection.LLMProfile.SystemPrompt
								task.PromptUserTemplate = selection.LLMProfile.UserPrompt
							case config.TranslationTypeMT:
								task.Provider = selection.MTProfile.Provider
							}

							if err := s.assignLocaleCopy(cfg, &task, file, sourcePattern, sourcePath); err != nil {
								return nil, nil, err
							}
							precomputeStableTaskCacheFields(&task)
							if filterFixes {
								mk := fixTargetMatchKey(task.SourcePath, task.TargetPath, task.TargetLocale, task.EntryKey)
								sk := fixMarkdownScopeKey(task.SourcePath, task.TargetPath, task.TargetLocale)
								inKey := false
								if len(fixSet) > 0 {
									_, inKey = fixSet[mk]
								}
								inMd := false
								if len(markdownScopeSet) > 0 {
									_, inMd = markdownScopeSet[sk]
								}
								if inKey {
									matchedFix[mk] = struct{}{}
								}
								if inMd {
									matchedMarkdownScopes[sk] = struct{}{}
								}
								if !inKey && !inMd {
									continue
								}
							}
							tasks = append(tasks, task)
						}
					}
				}
			}
		}
	}

	if len(filteredSourceOriginals) > 0 {
		unmatched := make([]string, 0)
		for _, original := range filteredSourceOriginals {
			if _, ok := matchedSourceOriginals[original]; !ok {
				unmatched = append(unmatched, original)
			}
		}
		slices.Sort(unmatched)
		if len(unmatched) > 0 {
			if len(unmatched) == 1 {
				return nil, nil, fmt.Errorf("planning tasks: unknown source file %q", unmatched[0])
			}
			return nil, nil, fmt.Errorf("planning tasks: unknown source files: %s", strings.Join(unmatched, ", "))
		}
	}

	if len(fixSet) > 0 {
		seen := make(map[string]struct{})
		for _, ft := range fixTargets {
			mk := fixTargetMatchKey(ft.SourcePath, ft.TargetPath, ft.TargetLocale, ft.EntryKey)
			if _, ok := matchedFix[mk]; ok {
				continue
			}
			if _, dup := seen[mk]; dup {
				continue
			}
			seen[mk] = struct{}{}
			planWarnings = append(planWarnings, fmt.Sprintf(
				"fix target matched no planned task (source=%s target=%s locale=%s key=%s)",
				ft.SourcePath, ft.TargetPath, ft.TargetLocale, ft.EntryKey,
			))
		}
	}
	if len(markdownScopeSet) > 0 {
		seen := make(map[string]struct{})
		for _, ms := range fixMarkdownScopes {
			sk := fixMarkdownScopeKey(ms.SourcePath, ms.TargetPath, ms.TargetLocale)
			if _, ok := matchedMarkdownScopes[sk]; ok {
				continue
			}
			if _, dup := seen[sk]; dup {
				continue
			}
			seen[sk] = struct{}{}
			planWarnings = append(planWarnings, fmt.Sprintf(
				"fix markdown scope matched no planned task (source=%s target=%s locale=%s)",
				ms.SourcePath, ms.TargetPath, ms.TargetLocale,
			))
		}
	}
	slices.Sort(planWarnings)

	return tasks, planWarnings, nil
}

type plannedSourceSnapshot struct {
	entries                   map[string]string
	entryContext              map[string]string
	parserMode                string
	sourceTextHashes          map[string]string
	sourceContextFingerprints map[string]string
	markdownLiterals          map[string]string
}

func normalizeTargetLocales(locales []string) ([]string, error) {
	if len(locales) == 0 {
		return nil, nil
	}

	seen := make(map[string]struct{}, len(locales))
	normalized := make([]string, 0, len(locales))
	for _, locale := range locales {
		trimmed := strings.TrimSpace(locale)
		if trimmed == "" {
			return nil, fmt.Errorf("target locale must not be empty")
		}
		if _, ok := seen[trimmed]; ok {
			continue
		}
		seen[trimmed] = struct{}{}
		normalized = append(normalized, trimmed)
	}

	return normalized, nil
}

func intersectLocales(locales, selected []string) []string {
	if len(locales) == 0 || len(selected) == 0 {
		return nil
	}

	selectedSet := make(map[string]struct{}, len(selected))
	for _, locale := range selected {
		selectedSet[locale] = struct{}{}
	}

	intersection := make([]string, 0, len(locales))
	for _, locale := range locales {
		if _, ok := selectedSet[locale]; ok {
			intersection = append(intersection, locale)
		}
	}

	return intersection
}

func resolvePromptVersion(profile config.LLMProfile) string {
	return hashSourceText(strings.Join([]string{
		"prompt_template=" + strings.TrimSpace(profile.Prompt),
		"system_template=" + strings.TrimSpace(profile.SystemPrompt),
		"user_template=" + strings.TrimSpace(profile.UserPrompt),
	}, "\n"))
}

// loadImportOptions reads a mapping's import filter file once per run. An empty path has no filters.
func (s *Service) loadImportOptions(path string) (translationfileparser.ImportOptions, error) {
	if path == "" {
		return translationfileparser.ImportOptions{}, nil
	}
	if cached, ok := s.importOptions[path]; ok {
		return cached, nil
	}
	content, err := s.readProjectFile(s.resolveProjectPattern(path))
	if err != nil {
		return translationfileparser.ImportOptions{}, fmt.Errorf("read import settings %q: %w", path, err)
	}
	opts, err := translationfileparser.ParseImportOptionsJSON(content)
	if err != nil {
		return translationfileparser.ImportOptions{}, fmt.Errorf("decode import settings %q: %w", path, err)
	}
	if s.importOptions == nil {
		s.importOptions = map[string]translationfileparser.ImportOptions{}
	}
	s.importOptions[path] = opts
	return opts, nil
}

func (s *Service) loadSourceEntries(parser *translationfileparser.Strategy, sourcePath, sourceLocale string, importOptions translationfileparser.ImportOptions) (map[string]string, map[string]string, string, error) {
	content, err := s.readProjectFile(sourcePath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil, "", fmt.Errorf("planning tasks: source file %q does not exist", sourcePath)
		}
		return nil, nil, "", fmt.Errorf("planning tasks: read source file %q: %w", sourcePath, err)
	}

	entries, entryContext, err := parser.ParseSourceWithImportOptions(sourcePath, content, sourceLocale, importOptions)
	if err != nil {
		return nil, nil, "", fmt.Errorf("planning tasks: parse source file %q: %w", sourcePath, err)
	}

	return entries, entryContext, parserModeForSource(sourcePath, content), nil
}

func (s *Service) loadSourceEntriesCached(parser *translationfileparser.Strategy, sourceCache map[string]plannedSourceSnapshot, sourcePath, sourceLocale, importSettings string, importOptions translationfileparser.ImportOptions) (plannedSourceSnapshot, error) {
	// The same source read through other import filters has other entries.
	cacheKey := sourcePath + "\x00" + importSettings
	if cached, ok := sourceCache[cacheKey]; ok {
		return cached, nil
	}

	entries, entryContext, parserMode, err := s.loadSourceEntries(parser, sourcePath, sourceLocale, importOptions)
	if err != nil {
		return plannedSourceSnapshot{}, err
	}

	sourceTextHashes := make(map[string]string, len(entries))
	sourceContextFingerprints := make(map[string]string, len(entries))
	for key, text := range entries {
		sourceTextHashes[key] = hashSourceText(normalizeSourceForCache(text))

		ctxVal := entryContext[key]
		effectiveContext := sanitizePromptContext(ctxVal, maxSourceContextLen)
		sourceContextFingerprints[key] = hashSourceText(strings.Join([]string{
			"source_context=" + normalizeSourceForCache(effectiveContext),
		}, "\n"))
	}

	snapshot := plannedSourceSnapshot{
		entries:                   entries,
		entryContext:              entryContext,
		parserMode:                parserMode,
		sourceTextHashes:          sourceTextHashes,
		sourceContextFingerprints: sourceContextFingerprints,
		markdownLiterals:          s.markdownPlaceholderLiterals(sourcePath),
	}
	sourceCache[cacheKey] = snapshot
	return snapshot, nil
}

type eventEmitter struct {
	notify func(Event)
	events chan Event
	done   chan struct{}
	mu     sync.Mutex
	closed bool
}

const (
	eventEmitterBufferSize = 1024
)

func newEventEmitter(onEvent func(Event)) *eventEmitter {
	if onEvent == nil {
		return nil
	}

	e := &eventEmitter{
		notify: onEvent,
		events: make(chan Event, eventEmitterBufferSize),
		done:   make(chan struct{}),
	}
	go e.run()
	return e
}

func (e *eventEmitter) run() {
	defer close(e.done)
	for ev := range e.events {
		e.notify(ev)
	}
}

func (e *eventEmitter) emit(ev Event) {
	if e == nil {
		return
	}

	e.mu.Lock()
	defer e.mu.Unlock()
	if e.closed {
		return
	}
	if e.isDroppable(ev) {
		select {
		case e.events <- ev:
		default:
		}
		return
	}
	e.events <- ev
}

func (e *eventEmitter) close() {
	if e == nil {
		return
	}

	e.mu.Lock()
	if e.closed {
		e.mu.Unlock()
		return
	}
	e.closed = true
	close(e.events)
	e.mu.Unlock()
	<-e.done
}

func (e *eventEmitter) isDroppable(ev Event) bool {
	switch ev.Kind {
	case EventTaskStart, EventTaskDone, EventPersisted:
		return true
	case EventContextMemory:
		return ev.ContextMemoryState == ContextMemoryStateProgress
	default:
		return false
	}
}

func resolveProfile(cfg *config.I18NConfig, groupName string) (string, config.LLMProfile, error) {
	bestPriority := -1
	bestProfile := ""

	for _, rule := range cfg.LLM.Rules {
		if rule.Group != groupName {
			continue
		}
		if rule.Priority > bestPriority {
			bestPriority = rule.Priority
			bestProfile = rule.Profile
		}
	}

	if strings.TrimSpace(bestProfile) == "" {
		bestProfile = "default"
	}

	profile, ok := cfg.LLM.Profiles[bestProfile]
	if !ok {
		return "", config.LLMProfile{}, fmt.Errorf("planning tasks: unresolvable profile %q for group %q", bestProfile, groupName)
	}

	return bestProfile, profile, nil
}

type translationSelection struct {
	Type        string
	ProfileName string
	LLMProfile  config.LLMProfile
	MTProfile   config.MTProfile
}

func resolveTranslation(cfg *config.I18NConfig, groupName string) (translationSelection, error) {
	if cfg.Translation == nil {
		profileName, profile, err := resolveProfile(cfg, groupName)
		if err != nil {
			return translationSelection{}, err
		}
		return translationSelection{
			Type:        config.TranslationTypeLLM,
			ProfileName: profileName,
			LLMProfile:  profile,
		}, nil
	}

	bestPriority := -1
	bestType := ""
	bestProfile := ""

	for _, rule := range cfg.Translation.Rules {
		if rule.Group != groupName {
			continue
		}
		if rule.Priority > bestPriority {
			bestPriority = rule.Priority
			bestType = rule.Type
			bestProfile = rule.Profile
		}
	}

	if strings.TrimSpace(bestProfile) == "" {
		bestType = cfg.Translation.Default.Type
		bestProfile = cfg.Translation.Default.Profile
	}

	switch strings.ToLower(strings.TrimSpace(bestType)) {
	case config.TranslationTypeLLM:
		profile, ok := cfg.LLM.Profiles[bestProfile]
		if !ok {
			return translationSelection{}, fmt.Errorf("planning tasks: unresolvable llm profile %q for group %q", bestProfile, groupName)
		}
		return translationSelection{Type: config.TranslationTypeLLM, ProfileName: bestProfile, LLMProfile: profile}, nil
	case config.TranslationTypeMT:
		if cfg.MT == nil {
			return translationSelection{}, fmt.Errorf("planning tasks: unresolvable mt profile %q for group %q", bestProfile, groupName)
		}
		profile, ok := cfg.MT.Profiles[bestProfile]
		if !ok {
			return translationSelection{}, fmt.Errorf("planning tasks: unresolvable mt profile %q for group %q", bestProfile, groupName)
		}
		return translationSelection{Type: config.TranslationTypeMT, ProfileName: bestProfile, MTProfile: profile}, nil
	default:
		return translationSelection{}, fmt.Errorf("planning tasks: unresolvable translation type %q for group %q", bestType, groupName)
	}
}

func resolveContextMemoryModel(profile config.LLMProfile, contextProfile *config.LLMContextMemoryProfile) (provider, model string) {
	provider = strings.TrimSpace(profile.Provider)
	model = strings.TrimSpace(profile.Model)
	if contextProfile == nil {
		return provider, model
	}
	if override := strings.TrimSpace(contextProfile.Provider); override != "" {
		provider = override
	}
	if override := strings.TrimSpace(contextProfile.Model); override != "" {
		model = override
	}
	return provider, model
}

func sortedGroupNames(groups map[string]config.GroupConfig) []string {
	names := make([]string, 0, len(groups))
	for name := range groups {
		names = append(names, name)
	}
	slices.Sort(names)
	return names
}

func sortedBucketNames(buckets map[string]config.BucketConfig) []string {
	names := make([]string, 0, len(buckets))
	for name := range buckets {
		names = append(names, name)
	}
	slices.Sort(names)
	return names
}

func sortedEntryKeys(entries map[string]string) []string {
	keys := make([]string, 0, len(entries))
	for key := range entries {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	return keys
}

func renderPrompt(prompt, sourceLocale, targetLocale, sourceText string) string {
	// BOLT OPTIMIZATION: Early returns for empty prompts or prompts without token delimiters.
	if prompt == "" {
		return ""
	}
	if !strings.Contains(prompt, "{") {
		return prompt
	}
	rendered := strings.ReplaceAll(prompt, tokenSource, sourceLocale)
	rendered = strings.ReplaceAll(rendered, tokenTarget, targetLocale)
	rendered = strings.ReplaceAll(rendered, tokenInput, sourceText)
	return rendered
}

func materializeTaskPrompts(task *Task) {
	if task == nil {
		return
	}
	// Invariant: assignment sites set SystemPrompt and UserPrompt together after rendering. The OR guard
	// is only safe under that pairing—if one field were set alone, returning here could skip filling the other.
	if strings.TrimSpace(task.SystemPrompt) != "" || strings.TrimSpace(task.UserPrompt) != "" {
		return
	}
	legacyRendered := renderPrompt(task.PromptLegacyTemplate, task.SourceLocale, task.TargetLocale, task.SourceText)
	systemRendered := renderPrompt(task.PromptSystemTemplate, task.SourceLocale, task.TargetLocale, task.SourceText)
	userRendered := renderPrompt(task.PromptUserTemplate, task.SourceLocale, task.TargetLocale, task.SourceText)
	if strings.TrimSpace(systemRendered) == "" {
		systemRendered = legacyRendered
	}
	task.SystemPrompt = systemRendered
	task.UserPrompt = userRendered
}

func materializeReportTaskPrompts(r *Report) {
	if r == nil {
		return
	}
	for i := range r.Executable {
		materializeTaskPrompts(&r.Executable[i])
	}
	for i := range r.Skipped {
		materializeTaskPrompts(&r.Skipped[i])
	}
}

func taskIdentity(targetPath, entryKey string) string {
	return targetPath + "::" + entryKey
}

func taskIdentityCandidates(task Task, projectRoot string) []string {
	identities := []string{
		taskLockIdentity(projectRoot, task.TargetPath, task.TargetLocale, task.EntryKey),
		preferredTaskIdentity(projectRoot, task.TargetPath, task.EntryKey),
		taskIdentity(task.TargetPath, task.EntryKey),
	}
	if rel, ok := relativizeProjectPath(projectRoot, task.TargetPath); ok {
		identities = append(identities, taskLockIdentity(projectRoot, rel, task.TargetLocale, task.EntryKey))
		identities = append(identities, taskIdentity(rel, task.EntryKey))
	}
	if isMarkdownEntryKey(task.EntryKey) {
		for _, entryKey := range legacyMarkdownEntryKeyCandidates(task.EntryKey) {
			identities = append(identities, taskLockIdentity(projectRoot, task.TargetPath, task.TargetLocale, entryKey))
			identities = append(identities, preferredTaskIdentity(projectRoot, task.TargetPath, entryKey))
			identities = append(identities, taskIdentity(task.TargetPath, entryKey))
			if rel, ok := relativizeProjectPath(projectRoot, task.TargetPath); ok {
				identities = append(identities, taskLockIdentity(projectRoot, rel, task.TargetLocale, entryKey))
				identities = append(identities, taskIdentity(rel, entryKey))
			}
		}
	}
	return dedupeStrings(identities)
}

func hashSourceText(source string) string {
	// BOLT OPTIMIZATION: Use unsafe string slice to avoid []byte(source) heap allocations.
	sum := sha512.Sum512(unsafe.Slice(unsafe.StringData(source), len(source)))
	// Bolt: Use hex.EncodeToString instead of fmt.Sprintf("%x") to avoid reflection/formatting overhead
	return hex.EncodeToString(sum[:])
}

// lockStoredFingerprint is a compact SHA-512 prefix (32 hex chars) stored in the lockfile.
// hashSourceText remains full-length for exact-cache keys and other non-lock uses.
func lockStoredFingerprint(preimage string) string {
	// BOLT OPTIMIZATION: Use unsafe string slice to avoid []byte(preimage) heap allocations.
	sum := sha512.Sum512(unsafe.Slice(unsafe.StringData(preimage), len(preimage)))
	// Bolt: Use hex.EncodeToString instead of fmt.Sprintf("%x") to avoid reflection/formatting overhead
	return hex.EncodeToString(sum[:16])
}

// lockFingerprintEqual reports whether a fingerprint stored in the lockfile
// equals a freshly computed compact fingerprint (32 hex chars).
// stored may be either the compact 32-char form or a legacy full-length
// 128-char SHA-512 hex digest; computed must always be the 32-char form.
// Argument order is load-bearing: do not pass (computed, stored).
func lockFingerprintEqual(stored, computed string) bool {
	if stored == computed {
		return true
	}
	if len(stored) != 128 {
		return false
	}
	decoded, err := hex.DecodeString(stored)
	if err != nil || len(decoded) != 64 {
		return false
	}
	// Bolt: Use hex.EncodeToString instead of fmt.Sprintf("%x") to avoid reflection/formatting overhead
	return hex.EncodeToString(decoded[:16]) == computed
}

// ParserModeForSource classifies a source file the same way hl run does (including strict FormatJS JSON).
func ParserModeForSource(path string, content []byte) string {
	return entrysplit.ParserModeForSource(path, content)
}

func parserModeForSource(path string, content []byte) string {
	return entrysplit.ParserModeForSource(path, content)
}
