package config

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/pkg/hyperlocaliseapi"
	"github.com/tidwall/jsonc"
	"gopkg.in/yaml.v3"
)

const (
	defaultConfigYAMLPath  = "i18n.yml"
	defaultConfigJSONCPath = "i18n.jsonc"
	DefaultCacheTimeoutSec = 5
	llmProviderOpenAI      = "openai"
	llmProviderAzureOpenAI = "azure_openai"
	llmProviderAnthropic   = "anthropic"
	llmProviderLMStudio    = "lmstudio"
	llmProviderGroq        = "groq"
	llmProviderMistral     = "mistral"
	llmProviderOllama      = "ollama"
	llmProviderGemini      = "gemini"
	llmProviderBedrock     = "bedrock"
	llmProviderOpenRouter  = "openrouter"
	llmProviderAIGateway   = "ai_gateway"
	llmDefaultProfile      = "default"
	defaultGroupName       = "default"
)

var safeLocalePattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]*$`)

// I18NConfig defines the i18n configuration file structure.
type I18NConfig struct {
	// Version pins the Hyperlocalise CLI version, for example hyperlocalise@1.2.3.
	Version       string                  `json:"version,omitempty"`
	Locales       LocaleConfig            `json:"locales" jsonschema:"required"`
	Buckets       map[string]BucketConfig `json:"buckets" jsonschema:"required"`
	Groups        map[string]GroupConfig  `json:"groups,omitempty"`
	LLM           LLMConfig               `json:"llm" jsonschema:"required"`
	Translation   *TranslationConfig      `json:"translation,omitempty"`
	MT            *MTConfig               `json:"mt,omitempty"`
	Hyperlocalise *HyperlocaliseConfig    `json:"hyperlocalise,omitempty"`
	Storage       *StorageConfig          `json:"storage,omitempty"`
	Cache         CacheConfig             `json:"cache,omitempty"`
	Spellcheck    *SpellcheckConfig       `json:"spellcheck,omitempty"`
	QA            *QAConfig               `json:"qa,omitempty"`
}

// QAConfig points to a local snapshot of the project's cloud QA policy and
// configures decision-model checks for `check --ai`.
type QAConfig struct {
	PolicyFile string         `json:"policy_file,omitempty"`
	AI         *AICheckConfig `json:"ai,omitempty"`
}

// AICheckConfig configures `hyperlocalise check --ai`.
type AICheckConfig struct {
	// Provider is auto (default), gemini (GEMINI_API_KEY, Google AI Studio)
	// or gateway (AI_GATEWAY_API_KEY, Vercel AI Gateway).
	Provider string `json:"provider,omitempty" jsonschema:"enum=auto,enum=gemini,enum=gateway"`
	// Model is a decision model: google/gemini-decision-2 (default) or
	// typesafe-ai/jev (gateway only).
	Model string `json:"model,omitempty"`
	// Checks limits the checks run. Empty runs all of them.
	Checks []string `json:"checks,omitempty"`
	// Severity of AI findings: warning (default) or error.
	Severity string `json:"severity,omitempty" jsonschema:"enum=warning,enum=error"`
	// Thresholds set the probability at or above which a Yes/No check is
	// reported, and for quality the lowest acceptable 0-1 score.
	Thresholds map[string]float64 `json:"thresholds,omitempty"`
}

// AICheckNames lists the checks `check --ai` supports.
var AICheckNames = []string{"mistranslation", "omission", "wrong_term", "untranslated", "tone_mismatch", "quality"}

// SpellcheckConfig points at resolved per-locale allow-list files.
type SpellcheckConfig struct {
	DictionaryDir string `json:"dictionary_dir,omitempty"`
}

// LocaleConfig configures source/target locales, fallback hierarchy, and copies.
type LocaleConfig struct {
	Source    string              `json:"source" jsonschema:"required"`
	Targets   []string            `json:"targets" jsonschema:"required"`
	Fallbacks map[string][]string `json:"fallbacks,omitempty"`
	// Copies maps a target locale to the locale whose catalog should be copied
	// instead of translated. Example: en-AU copies en-GB.
	Copies map[string]string `json:"copies,omitempty"`
	// Mapping maps a target locale to the code written into local target paths for
	// {{target}} and [locale]. Example: pt-BR maps to pt_BR. Native sync merges it over the
	// project's localeCodeMapping. The locale sent to the API is never mapped.
	Mapping map[string]string `json:"mapping,omitempty"`
}

// CopyOrigin returns the locale that locale copies, if configured.
func (c LocaleConfig) CopyOrigin(locale string) (string, bool) {
	if len(c.Copies) == 0 {
		return "", false
	}
	origin, ok := c.Copies[locale]
	if !ok || strings.TrimSpace(origin) == "" {
		return "", false
	}
	return origin, true
}

// BucketConfig defines file mappings for a bucket.
type BucketConfig struct {
	Files []BucketFileMapping `json:"files" jsonschema:"required"`
}

// MaxCloudSourcePathLength matches the Hyperlocalise API sourcePath limit on upload and download.
const MaxCloudSourcePathLength = 2048

// BucketFileMapping defines source/target file paths for a bucket.
type BucketFileMapping struct {
	From string `json:"from" jsonschema:"required"`
	To   string `json:"to" jsonschema:"required"`
	// CloudPath preserves the Cloud source identity independently of local paths.
	CloudPath string `json:"cloud_path,omitempty"`
	// SRX is an optional sentence-segmentation spec for `run`.
	// Use a built-in template name (default, html, markdown) or a project-relative SRX 2.0 file.
	SRX string `json:"srx,omitempty"`
	// ImportSettings is an optional project-relative JSON file of import filters, in the
	// shape `hl entries --import-settings` reads. `run` translates only the strings a
	// .json or .jsonc source's JSON filters include and leaves every other value as it is.
	ImportSettings string `json:"import_settings,omitempty"`
}

// GroupConfig selects locales and buckets.
type GroupConfig struct {
	Targets []string `json:"targets,omitempty"`
	Buckets []string `json:"buckets,omitempty"`
}

// LLMConfig defines model defaults, locale groups, and override rules.
type LLMConfig struct {
	Profiles      map[string]LLMProfile    `json:"profiles" jsonschema:"required"`
	ContextMemory *LLMContextMemoryProfile `json:"context_memory,omitempty"`
	Rules         []LLMRule                `json:"rules,omitempty"`
}

// LLMProfile contains provider/model prompt configuration.
type LLMProfile struct {
	Provider     string `json:"provider" jsonschema:"required"`
	Model        string `json:"model" jsonschema:"required"`
	Prompt       string `json:"prompt,omitempty"`
	SystemPrompt string `json:"system_prompt,omitempty"`
	UserPrompt   string `json:"user_prompt,omitempty"`
}

// LLMContextMemoryProfile configures provider/model for context memory building.
type LLMContextMemoryProfile struct {
	Provider string `json:"provider" jsonschema:"required"`
	Model    string `json:"model" jsonschema:"required"`
}

// LLMRule applies a profile for a specific group.
type LLMRule struct {
	Priority int    `json:"priority" jsonschema:"required"`
	Group    string `json:"group" jsonschema:"required"`
	Profile  string `json:"profile" jsonschema:"required"`
}

// StorageConfig configures remote storage adapter sync settings.
type StorageConfig struct {
	Adapter string          `json:"adapter" jsonschema:"required"`
	Config  json.RawMessage `json:"config,omitempty"`
}

// HyperlocaliseConfig configures the public Hyperlocalise web API used by sync commands.
type HyperlocaliseConfig struct {
	ProjectID    string `json:"project_id,omitempty"`
	ProjectIDEnv string `json:"project_id_env,omitempty"`
	APIBaseURL   string `json:"api_base_url,omitempty"`
	// PublicAPIBaseURL is where `sync push` uploads source files. It defaults to the public API
	// when api_base_url is the default, and to api_base_url otherwise.
	PublicAPIBaseURL string `json:"public_api_base_url,omitempty"`
	APIKeyEnv        string `json:"api_key_env,omitempty"`
	TimeoutSeconds   int    `json:"timeout_seconds,omitempty"`
}

const (
	// DefaultHyperlocaliseAPIBaseURL is the web app's API.
	DefaultHyperlocaliseAPIBaseURL = "https://hyperlocalise.com/api"
	// DefaultHyperlocalisePublicAPIBaseURL is the public API.
	DefaultHyperlocalisePublicAPIBaseURL = "https://public-api.hyperlocalise.com"
)

// CacheConfig configures the remote caching service client.
type CacheConfig struct {
	Enabled        bool   `json:"enabled,omitempty"`
	Endpoint       string `json:"endpoint,omitempty"`
	ProjectKeyEnv  string `json:"project_key_env,omitempty"`
	TimeoutSeconds int    `json:"timeout_seconds,omitempty"`
}

// Load parses and validates i18n configuration from path.
// When path is empty, it prefers i18n.yml and falls back to i18n.jsonc only when that file exists.
func Load(path string) (*I18NConfig, error) {
	if strings.TrimSpace(path) == "" {
		path = resolveDefaultPath()
	}

	content, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("open i18n config: %w", err)
	}

	jsonContent, err := normalizeConfigContent(path, content)
	if err != nil {
		return nil, err
	}

	decoder := json.NewDecoder(bytes.NewReader(jsonContent))
	decoder.DisallowUnknownFields()

	var cfg I18NConfig
	if err := decoder.Decode(&cfg); err != nil {
		return nil, fmt.Errorf("decode i18n config: %w", err)
	}

	if err := expectEOF(decoder); err != nil {
		return nil, err
	}

	cfg.applyDefaults()

	if err := cfg.Validate(); err != nil {
		return nil, fmt.Errorf("validate i18n config: %w", err)
	}
	if err := cfg.validateProjectPaths(filepath.Dir(path)); err != nil {
		return nil, fmt.Errorf("validate i18n config: %w", err)
	}

	return &cfg, nil
}

// ConfigDirectory returns the canonical directory containing the i18n config file.
func ConfigDirectory(path string) (string, error) {
	if strings.TrimSpace(path) == "" {
		path = resolveDefaultPath()
	}
	dir := filepath.Dir(path)
	if !filepath.IsAbs(dir) {
		wd, err := os.Getwd()
		if err != nil {
			return "", fmt.Errorf("resolve config directory: %w", err)
		}
		dir = filepath.Join(wd, dir)
	}
	return canonicalPathForContainment(dir)
}

func resolveDefaultPath() string {
	if _, err := os.Stat(defaultConfigYAMLPath); err == nil {
		return defaultConfigYAMLPath
	}
	if _, err := os.Stat(defaultConfigJSONCPath); err == nil {
		return defaultConfigJSONCPath
	}

	return defaultConfigYAMLPath
}

func normalizeConfigContent(path string, content []byte) ([]byte, error) {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".yaml", ".yml":
		return yamlToJSON(content)
	default:
		return jsonc.ToJSON(content), nil
	}
}

func yamlToJSON(content []byte) ([]byte, error) {
	var payload any
	if err := yaml.Unmarshal(content, &payload); err != nil {
		return nil, fmt.Errorf("decode i18n config: %w", err)
	}

	normalized, err := normalizeYAMLValue(payload)
	if err != nil {
		return nil, fmt.Errorf("decode i18n config: %w", err)
	}

	jsonContent, err := json.Marshal(normalized)
	if err != nil {
		return nil, fmt.Errorf("decode i18n config: %w", err)
	}

	return jsonContent, nil
}

func normalizeYAMLValue(value any) (any, error) {
	switch typed := value.(type) {
	case map[string]any:
		normalized := make(map[string]any, len(typed))
		for key, item := range typed {
			converted, err := normalizeYAMLValue(item)
			if err != nil {
				return nil, err
			}
			normalized[key] = converted
		}
		return normalized, nil
	case []any:
		normalized := make([]any, 0, len(typed))
		for _, item := range typed {
			converted, err := normalizeYAMLValue(item)
			if err != nil {
				return nil, err
			}
			normalized = append(normalized, converted)
		}
		return normalized, nil
	default:
		return value, nil
	}
}

// Validate validates all cross-field i18n configuration semantics.
func (c I18NConfig) Validate() error {
	if err := c.validateVersion(); err != nil {
		return err
	}

	targetSet, err := c.validateLocales()
	if err != nil {
		return err
	}

	bucketSet, err := c.validateBuckets()
	if err != nil {
		return err
	}

	groupSet, err := c.validateGroups(targetSet, bucketSet)
	if err != nil {
		return err
	}

	if err := c.validateLLM(groupSet); err != nil {
		return err
	}

	if err := c.validateMT(); err != nil {
		return err
	}
	if err := c.validateTranslation(groupSet); err != nil {
		return err
	}

	if err := c.validateStorage(); err != nil {
		return err
	}
	if err := c.validateHyperlocalise(); err != nil {
		return err
	}
	if err := c.validateCache(); err != nil {
		return err
	}
	if err := c.validateSpellcheck(); err != nil {
		return err
	}
	if err := c.validateAICheck(); err != nil {
		return err
	}

	return nil
}

func (c *I18NConfig) applyDefaults() {
	c.applyDefaultGroups()
	c.applyHyperlocaliseDefaults()
	c.Cache.applyDefaults()
}

func (c *I18NConfig) applyHyperlocaliseDefaults() {
	if c.Hyperlocalise == nil {
		return
	}
	c.Hyperlocalise.applyDefaults()
}

func (c *HyperlocaliseConfig) applyDefaults() {
	defaultAPI := strings.TrimRight(strings.TrimSpace(c.APIBaseURL), "/")
	if defaultAPI == "" {
		c.APIBaseURL = DefaultHyperlocaliseAPIBaseURL
	}
	if strings.TrimSpace(c.PublicAPIBaseURL) == "" {
		// A workspace on another API host (staging, a local server) keeps uploading there.
		if defaultAPI == "" || defaultAPI == DefaultHyperlocaliseAPIBaseURL {
			c.PublicAPIBaseURL = DefaultHyperlocalisePublicAPIBaseURL
		} else {
			c.PublicAPIBaseURL = c.APIBaseURL
		}
	}
	if strings.TrimSpace(c.APIKeyEnv) == "" {
		c.APIKeyEnv = "HYPERLOCALISE_API_KEY"
	}
	if strings.TrimSpace(c.ProjectIDEnv) == "" {
		c.ProjectIDEnv = "HYPERLOCALISE_PROJECT_ID"
	}
	if c.TimeoutSeconds == 0 {
		c.TimeoutSeconds = 1200
	}
}

func (c *I18NConfig) applyDefaultGroups() {
	if len(c.Groups) != 0 {
		return
	}

	buckets := make([]string, 0, len(c.Buckets))
	for name := range c.Buckets {
		buckets = append(buckets, name)
	}
	slices.Sort(buckets)

	c.Groups = map[string]GroupConfig{
		defaultGroupName: {
			Targets: append([]string(nil), c.Locales.Targets...),
			Buckets: buckets,
		},
	}
}

func (c *CacheConfig) applyDefaults() {
	if c.Enabled && c.TimeoutSeconds == 0 {
		c.TimeoutSeconds = DefaultCacheTimeoutSec
	}
}

func expectEOF(decoder *json.Decoder) error {
	var extra json.RawMessage
	if err := decoder.Decode(&extra); err != nil {
		if err == io.EOF {
			return nil
		}

		return fmt.Errorf("decode trailing i18n config content: %w", err)
	}

	return fmt.Errorf("decode trailing i18n config content: unexpected trailing JSON value")
}

func (c I18NConfig) validateLocales() (map[string]struct{}, error) {
	if strings.TrimSpace(c.Locales.Source) == "" {
		return nil, fmt.Errorf("locales.source: must not be empty")
	}
	if !safeLocalePattern.MatchString(c.Locales.Source) {
		return nil, fmt.Errorf("locales.source: invalid locale %q", c.Locales.Source)
	}

	if len(c.Locales.Targets) == 0 {
		return nil, fmt.Errorf("locales.targets: must not be empty")
	}

	targetSet := make(map[string]struct{}, len(c.Locales.Targets))

	for i, target := range c.Locales.Targets {
		if strings.TrimSpace(target) == "" {
			return nil, fmt.Errorf("locales.targets[%d]: must not be empty", i)
		}
		if !safeLocalePattern.MatchString(target) {
			return nil, fmt.Errorf("locales.targets[%d]: invalid locale %q", i, target)
		}

		if target == c.Locales.Source {
			return nil, fmt.Errorf("locales.targets[%d]: source locale %q is not allowed in targets", i, c.Locales.Source)
		}

		if _, exists := targetSet[target]; exists {
			return nil, fmt.Errorf("locales.targets[%d]: duplicate locale %q", i, target)
		}

		targetSet[target] = struct{}{}
	}

	if err := c.validateFallbacks(targetSet); err != nil {
		return nil, err
	}

	if err := c.validateCopies(targetSet); err != nil {
		return nil, err
	}

	if err := c.validateLocaleMapping(); err != nil {
		return nil, err
	}

	return targetSet, nil
}

func (c I18NConfig) validateFallbacks(targetSet map[string]struct{}) error {
	for locale, chain := range c.Locales.Fallbacks {
		if _, exists := targetSet[locale]; !exists {
			return fmt.Errorf("locales.fallbacks.%s: fallback key must exist in locales.targets", locale)
		}

		if len(chain) == 0 {
			return fmt.Errorf("locales.fallbacks.%s: fallback chain must not be empty", locale)
		}

		seen := make(map[string]struct{}, len(chain))

		for i, candidate := range chain {
			if strings.TrimSpace(candidate) == "" {
				return fmt.Errorf("locales.fallbacks.%s[%d]: must not be empty", locale, i)
			}

			if candidate == locale {
				return fmt.Errorf("locales.fallbacks.%s[%d]: self-reference is not allowed", locale, i)
			}

			if _, exists := seen[candidate]; exists {
				return fmt.Errorf("locales.fallbacks.%s[%d]: duplicate locale %q", locale, i, candidate)
			}

			if candidate != c.Locales.Source {
				if _, exists := targetSet[candidate]; !exists {
					return fmt.Errorf("locales.fallbacks.%s[%d]: locale %q must be in locales.targets or locales.source", locale, i, candidate)
				}
			}

			seen[candidate] = struct{}{}
		}
	}

	if err := c.validateFallbackCycles(); err != nil {
		return err
	}

	return nil
}

// LocaleMappingCodeMaxLength is the longest export code locales.mapping accepts, as the
// project's localeCodeMapping does.
const LocaleMappingCodeMaxLength = 64

var localeMappingCodePattern = regexp.MustCompile(`^[A-Za-z0-9_+.-]+$`)

// ValidateLocaleMappingCode reports whether code can be written for a locale in a path.
func ValidateLocaleMappingCode(code string) error {
	if code == "" || len(code) > LocaleMappingCodeMaxLength {
		return fmt.Errorf("must be 1 to %d characters", LocaleMappingCodeMaxLength)
	}
	if !localeMappingCodePattern.MatchString(code) {
		return fmt.Errorf("invalid code %q: use letters, digits, '_', '+', '.' or '-'", code)
	}
	if code == "." || strings.Contains(code, "..") {
		return fmt.Errorf("invalid code %q: must not be '.' or contain '..'", code)
	}
	return nil
}

func (c I18NConfig) validateLocaleMapping() error {
	for locale, code := range c.Locales.Mapping {
		if strings.TrimSpace(locale) == "" {
			return fmt.Errorf("locales.mapping: locale key must not be empty")
		}
		if err := ValidateLocaleMappingCode(code); err != nil {
			return fmt.Errorf("locales.mapping.%s: %w", locale, err)
		}
	}
	return nil
}

func (c I18NConfig) validateCopies(targetSet map[string]struct{}) error {
	for locale, origin := range c.Locales.Copies {
		if _, exists := targetSet[locale]; !exists {
			return fmt.Errorf("locales.copies.%s: copy key must exist in locales.targets", locale)
		}

		if strings.TrimSpace(origin) == "" {
			return fmt.Errorf("locales.copies.%s: origin must not be empty", locale)
		}

		if origin == locale {
			return fmt.Errorf("locales.copies.%s: self-reference is not allowed", locale)
		}

		if origin != c.Locales.Source {
			if _, exists := targetSet[origin]; !exists {
				return fmt.Errorf("locales.copies.%s: origin %q must be in locales.targets or locales.source", locale, origin)
			}
		}

		if _, originIsCopy := c.Locales.Copies[origin]; originIsCopy {
			return fmt.Errorf("locales.copies.%s: origin %q is itself a copy locale; copy from that locale's origin instead", locale, origin)
		}

		if _, hasFallback := c.Locales.Fallbacks[locale]; hasFallback {
			return fmt.Errorf("locales.copies.%s: must not also be set in locales.fallbacks", locale)
		}
	}

	return nil
}

func (c I18NConfig) spellcheckDictionaryDir() string {
	if c.Spellcheck == nil {
		return ""
	}
	return strings.TrimSpace(c.Spellcheck.DictionaryDir)
}

func (c I18NConfig) validateSpellcheck() error {
	dir := c.spellcheckDictionaryDir()
	if dir == "" {
		return nil
	}
	normalized := filepath.ToSlash(dir)
	for _, segment := range strings.Split(normalized, "/") {
		if segment == ".." {
			return fmt.Errorf("spellcheck.dictionary_dir must not contain parent directory traversal")
		}
	}
	return nil
}

func (c I18NConfig) validateAICheck() error {
	if c.QA == nil || c.QA.AI == nil {
		return nil
	}
	ai := c.QA.AI
	switch strings.ToLower(strings.TrimSpace(ai.Provider)) {
	case "", "auto", "gemini", "gateway":
	default:
		return fmt.Errorf("qa.ai.provider: must be auto, gemini or gateway")
	}
	switch strings.ToLower(strings.TrimSpace(ai.Severity)) {
	case "", "warning", "error":
	default:
		return fmt.Errorf("qa.ai.severity: must be warning or error")
	}
	known := make(map[string]bool, len(AICheckNames))
	for _, name := range AICheckNames {
		known[name] = true
	}
	for i, name := range ai.Checks {
		if !known[strings.ToLower(strings.TrimSpace(name))] {
			return fmt.Errorf("qa.ai.checks[%d]: unknown check %q", i, name)
		}
	}
	for name, value := range ai.Thresholds {
		if !known[name] {
			return fmt.Errorf("qa.ai.thresholds.%s: unknown check", name)
		}
		if value <= 0 || value > 1 {
			return fmt.Errorf("qa.ai.thresholds.%s: must be in (0, 1]", name)
		}
	}
	return nil
}

// ResolveSpellcheckDictionaryDir returns the overlay directory from --dictionary-dir,
// then spellcheck.dictionary_dir. Relative paths join configDir.
func ResolveSpellcheckDictionaryDir(cfg *I18NConfig, flagDir, configDir string) string {
	dir := strings.TrimSpace(flagDir)
	if dir == "" && cfg != nil {
		dir = cfg.spellcheckDictionaryDir()
	}
	if dir == "" {
		return ""
	}
	if filepath.IsAbs(dir) {
		return dir
	}
	if strings.TrimSpace(configDir) == "" {
		return dir
	}
	return filepath.Join(configDir, dir)
}

func (c I18NConfig) validateProjectPaths(configDir string) error {
	root, err := canonicalPathForContainment(configDir)
	if err != nil {
		return fmt.Errorf("resolve config directory: %w", err)
	}

	if dir := c.spellcheckDictionaryDir(); dir != "" {
		if err := validateProjectPath(root, dir); err != nil {
			return fmt.Errorf("spellcheck.dictionary_dir: %w", err)
		}
	}

	for bucketName, bucket := range c.Buckets {
		for i, file := range bucket.Files {
			if err := validateProjectPath(root, file.From); err != nil {
				return fmt.Errorf("buckets.%s.files[%d].from: %w", bucketName, i, err)
			}
			if err := validateProjectPath(root, file.To); err != nil {
				return fmt.Errorf("buckets.%s.files[%d].to: %w", bucketName, i, err)
			}
			if err := validateSRXPath(root, file.SRX); err != nil {
				return fmt.Errorf("buckets.%s.files[%d].srx: %w", bucketName, i, err)
			}
			if err := validateProjectFilePath(root, file.ImportSettings); err != nil {
				return fmt.Errorf("buckets.%s.files[%d].import_settings: %w", bucketName, i, err)
			}
		}
	}

	return nil
}

func validateProjectPath(root, value string) error {
	trimmed := strings.TrimSpace(value)
	normalized := filepath.ToSlash(trimmed)
	for _, segment := range strings.Split(normalized, "/") {
		if segment == ".." {
			return fmt.Errorf("path must not contain parent directory traversal")
		}
	}

	candidate := trimmed
	if !filepath.IsAbs(candidate) {
		candidate = filepath.Join(root, candidate)
	}
	cleaned, err := canonicalPathForContainment(candidate)
	if err != nil {
		return fmt.Errorf("resolve path: %w", err)
	}
	if err := ensurePathUnderRoot(root, cleaned); err != nil {
		return err
	}

	return nil
}

func canonicalPathForContainment(path string) (string, error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	if resolved, err := filepath.EvalSymlinks(abs); err == nil {
		return resolved, nil
	}

	dir := abs
	var suffix []string
	for {
		resolved, err := filepath.EvalSymlinks(dir)
		if err == nil {
			for i := len(suffix) - 1; i >= 0; i-- {
				resolved = filepath.Join(resolved, suffix[i])
			}
			return filepath.Clean(resolved), nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return filepath.Clean(abs), nil
		}
		suffix = append(suffix, filepath.Base(dir))
		dir = parent
	}
}

func ensurePathUnderRoot(root, candidate string) error {
	rel, err := filepath.Rel(root, candidate)
	if err != nil {
		return fmt.Errorf("resolve relative path: %w", err)
	}
	rel = filepath.ToSlash(rel)
	if rel == ".." || strings.HasPrefix(rel, "../") {
		return fmt.Errorf("path %q escapes config directory %q", candidate, root)
	}

	return nil
}

func (c I18NConfig) validateFallbackCycles() error {
	state := make(map[string]int, len(c.Locales.Fallbacks))

	var visit func(locale string) error
	visit = func(locale string) error {
		state[locale] = 1

		for _, candidate := range c.Locales.Fallbacks[locale] {
			_, hasFallback := c.Locales.Fallbacks[candidate]
			if !hasFallback {
				continue
			}

			switch state[candidate] {
			case 1:
				return fmt.Errorf("locales.fallbacks.%s: cycle detected through %q", locale, candidate)
			case 0:
				if err := visit(candidate); err != nil {
					return err
				}
			}
		}

		state[locale] = 2

		return nil
	}

	for locale := range c.Locales.Fallbacks {
		if state[locale] == 0 {
			if err := visit(locale); err != nil {
				return err
			}
		}
	}

	return nil
}

func (c I18NConfig) validateBuckets() (map[string]struct{}, error) {
	if len(c.Buckets) == 0 {
		return nil, fmt.Errorf("buckets: must not be empty")
	}

	bucketSet := make(map[string]struct{}, len(c.Buckets))

	for name, bucket := range c.Buckets {
		if strings.TrimSpace(name) == "" {
			return nil, fmt.Errorf("buckets: bucket name must not be empty")
		}

		if _, exists := bucketSet[name]; exists {
			return nil, fmt.Errorf("buckets.%s: duplicate bucket name", name)
		}

		if err := validateBucket(name, bucket); err != nil {
			return nil, err
		}

		bucketSet[name] = struct{}{}
	}

	return bucketSet, nil
}

func validateBucket(name string, bucket BucketConfig) error {
	if len(bucket.Files) == 0 {
		return fmt.Errorf("buckets.%s.files: must not be empty", name)
	}

	for i, file := range bucket.Files {
		if strings.TrimSpace(file.From) == "" {
			return fmt.Errorf("buckets.%s.files[%d].from: must not be empty", name, i)
		}

		if strings.TrimSpace(file.To) == "" {
			return fmt.Errorf("buckets.%s.files[%d].to: must not be empty", name, i)
		}

		if err := ValidateCloudPathMapping(file); err != nil {
			return fmt.Errorf("buckets.%s.files[%d].cloud_path: %w", name, i, err)
		}

		fromSuffix := getFileSuffix(file.From)
		toSuffix := getFileSuffix(file.To)
		if !containsPlaceholder(fromSuffix) && !containsPlaceholder(toSuffix) && fromSuffix != toSuffix && !isSupportedImageSuffixPair(fromSuffix, toSuffix) {
			return fmt.Errorf("buckets.%s.files[%d]: file suffix mismatch: from=%q and to=%q must have the same extension", name, i, file.From, file.To)
		}
		if err := validateSRXSpec(name, i, file.SRX); err != nil {
			return err
		}
		if settings := strings.TrimSpace(file.ImportSettings); settings != "" {
			if err := validateRelativeConfigPath(settings); err != nil {
				return fmt.Errorf("buckets.%s.files[%d].import_settings: %w", name, i, err)
			}
		}
	}

	return nil
}

func validateSRXSpec(bucketName string, index int, spec string) error {
	trimmed := strings.TrimSpace(spec)
	if trimmed == "" || isNamedSRXTemplate(trimmed) {
		return nil
	}
	if err := validateRelativeConfigPath(trimmed); err != nil {
		return fmt.Errorf("buckets.%s.files[%d].srx: %w", bucketName, index, err)
	}
	return nil
}

func validateSRXPath(root, spec string) error {
	if isNamedSRXTemplate(spec) {
		return nil
	}
	return validateProjectFilePath(root, spec)
}

// validateProjectFilePath checks that a non-empty path names an existing file inside the project.
func validateProjectFilePath(root, path string) error {
	trimmed := strings.TrimSpace(path)
	if trimmed == "" {
		return nil
	}
	if err := validateProjectPath(root, trimmed); err != nil {
		return err
	}
	candidate := trimmed
	if !filepath.IsAbs(candidate) {
		candidate = filepath.Join(root, candidate)
	}
	cleaned, err := canonicalPathForContainment(candidate)
	if err != nil {
		return fmt.Errorf("resolve path: %w", err)
	}
	info, err := os.Stat(cleaned)
	if err != nil {
		return fmt.Errorf("file %q does not exist", trimmed)
	}
	if info.IsDir() {
		return fmt.Errorf("path %q must be a file", trimmed)
	}
	return nil
}

func isNamedSRXTemplate(spec string) bool {
	switch strings.ToLower(strings.TrimSpace(spec)) {
	case "default", "html", "markdown":
		return true
	default:
		return false
	}
}

func validateRelativeConfigPath(value string) error {
	normalized := filepath.ToSlash(strings.TrimSpace(value))
	if normalized == "" {
		return fmt.Errorf("must not be empty")
	}
	for _, segment := range strings.Split(normalized, "/") {
		if segment == ".." {
			return fmt.Errorf("path must not contain parent directory traversal")
		}
	}
	return nil
}

func getFileSuffix(path string) string {
	return filepath.Ext(path)
}

func containsPlaceholder(s string) bool {
	return strings.Contains(s, "[locale]") ||
		strings.Contains(s, "{{source}}") ||
		strings.Contains(s, "{{target}}") ||
		strings.Contains(s, "{{localeDir}}")
}

func isSupportedImageSuffixPair(fromSuffix, toSuffix string) bool {
	return isSupportedImageSuffix(fromSuffix) && isSupportedImageSuffix(toSuffix)
}

func isSupportedImageSuffix(suffix string) bool {
	switch strings.ToLower(strings.TrimSpace(suffix)) {
	case ".png", ".jpg", ".jpeg", ".webp":
		return true
	default:
		return false
	}
}

func (c I18NConfig) validateGroups(targetSet map[string]struct{}, bucketSet map[string]struct{}) (map[string]struct{}, error) {
	groupSet := make(map[string]struct{}, len(c.Groups))

	for groupName, group := range c.Groups {
		if strings.TrimSpace(groupName) == "" {
			return nil, fmt.Errorf("groups: group name must not be empty")
		}

		if len(group.Targets) == 0 && len(group.Buckets) == 0 {
			return nil, fmt.Errorf("groups.%s: targets and buckets cannot both be empty", groupName)
		}

		if err := validateGroupTargets(groupName, group.Targets, targetSet); err != nil {
			return nil, err
		}

		if err := validateGroupBuckets(groupName, group.Buckets, bucketSet); err != nil {
			return nil, err
		}

		groupSet[groupName] = struct{}{}
	}

	return groupSet, nil
}

func validateGroupTargets(groupName string, targets []string, targetSet map[string]struct{}) error {
	seen := make(map[string]struct{}, len(targets))

	for i, locale := range targets {
		if strings.TrimSpace(locale) == "" {
			return fmt.Errorf("groups.%s.targets[%d]: must not be empty", groupName, i)
		}

		if _, exists := targetSet[locale]; !exists {
			return fmt.Errorf("groups.%s.targets[%d]: locale %q must exist in locales.targets", groupName, i, locale)
		}

		if _, exists := seen[locale]; exists {
			return fmt.Errorf("groups.%s.targets[%d]: duplicate locale %q", groupName, i, locale)
		}

		seen[locale] = struct{}{}
	}

	return nil
}

func validateGroupBuckets(groupName string, buckets []string, bucketSet map[string]struct{}) error {
	seen := make(map[string]struct{}, len(buckets))

	for i, bucketName := range buckets {
		if strings.TrimSpace(bucketName) == "" {
			return fmt.Errorf("groups.%s.buckets[%d]: must not be empty", groupName, i)
		}

		if _, exists := bucketSet[bucketName]; !exists {
			return fmt.Errorf("groups.%s.buckets[%d]: bucket %q must exist in buckets", groupName, i, bucketName)
		}

		if _, exists := seen[bucketName]; exists {
			return fmt.Errorf("groups.%s.buckets[%d]: duplicate bucket %q", groupName, i, bucketName)
		}

		seen[bucketName] = struct{}{}
	}

	return nil
}

func (c I18NConfig) validateLLM(groupSet map[string]struct{}) error {
	if len(c.LLM.Profiles) == 0 {
		return fmt.Errorf("llm.profiles: must not be empty")
	}

	defaultProfile, exists := c.LLM.Profiles[llmDefaultProfile]
	if !exists {
		return fmt.Errorf("llm.profiles.%s: is required", llmDefaultProfile)
	}

	if err := validateProfile("llm.profiles.default", defaultProfile); err != nil {
		return err
	}

	for profileName, profile := range c.LLM.Profiles {
		if strings.TrimSpace(profileName) == "" {
			return fmt.Errorf("llm.profiles: profile name must not be empty")
		}

		if profileName == llmDefaultProfile {
			continue
		}

		if err := validateProfile("llm.profiles."+profileName, profile); err != nil {
			return err
		}
	}

	for i, rule := range c.LLM.Rules {
		if err := validateRule(i, rule, c.LLM.Profiles, groupSet); err != nil {
			return err
		}
	}
	if c.LLM.ContextMemory != nil {
		if err := validateContextMemoryProfile("llm.context_memory", *c.LLM.ContextMemory); err != nil {
			return err
		}
	}

	return nil
}

func validateProfile(fieldPrefix string, profile LLMProfile) error {
	provider := strings.ToLower(strings.TrimSpace(profile.Provider))
	if provider == "" {
		return fmt.Errorf("%s.provider: must not be empty", fieldPrefix)
	}

	switch provider {
	case llmProviderOpenAI, llmProviderAzureOpenAI, llmProviderAnthropic, llmProviderLMStudio, llmProviderGroq, llmProviderMistral, llmProviderOllama, llmProviderGemini, llmProviderBedrock, llmProviderOpenRouter, llmProviderAIGateway:
	default:
		return fmt.Errorf("%s.provider: unsupported provider %q", fieldPrefix, profile.Provider)
	}

	if strings.TrimSpace(profile.Model) == "" {
		return fmt.Errorf("%s.model: must not be empty", fieldPrefix)
	}

	return nil
}

func validateContextMemoryProfile(fieldPrefix string, profile LLMContextMemoryProfile) error {
	return validateProfile(fieldPrefix, LLMProfile{
		Provider: profile.Provider,
		Model:    profile.Model,
	})
}

func validateRule(index int, rule LLMRule, profiles map[string]LLMProfile, groupSet map[string]struct{}) error {
	if rule.Priority < 0 {
		return fmt.Errorf("llm.rules[%d].priority: must be >= 0", index)
	}

	if strings.TrimSpace(rule.Group) == "" {
		return fmt.Errorf("llm.rules[%d].group: must not be empty", index)
	}

	if strings.TrimSpace(rule.Profile) == "" {
		return fmt.Errorf("llm.rules[%d].profile: must not be empty", index)
	}

	if _, exists := groupSet[rule.Group]; !exists {
		return fmt.Errorf("llm.rules[%d].group: unknown group %q", index, rule.Group)
	}

	if _, exists := profiles[rule.Profile]; !exists {
		return fmt.Errorf("llm.rules[%d].profile: unknown profile %q", index, rule.Profile)
	}

	return nil
}

func (c I18NConfig) validateStorage() error {
	if c.Storage == nil {
		return nil
	}

	if strings.TrimSpace(c.Storage.Adapter) == "" {
		return fmt.Errorf("storage.adapter: must not be empty")
	}

	return nil
}

func (c I18NConfig) validateHyperlocalise() error {
	if c.Hyperlocalise == nil {
		return nil
	}

	if strings.TrimSpace(c.Hyperlocalise.APIBaseURL) == "" {
		return fmt.Errorf("hyperlocalise.api_base_url: must not be empty")
	}
	if err := hyperlocaliseapi.ValidateAPIBaseURL(c.Hyperlocalise.APIBaseURL); err != nil {
		return err
	}
	if strings.TrimSpace(c.Hyperlocalise.APIKeyEnv) == "" {
		return fmt.Errorf("hyperlocalise.api_key_env: must not be empty")
	}
	if strings.TrimSpace(c.Hyperlocalise.ProjectID) == "" && strings.TrimSpace(c.Hyperlocalise.ProjectIDEnv) == "" {
		return fmt.Errorf("hyperlocalise.project_id: must be set when hyperlocalise.project_id_env is empty")
	}
	if c.Hyperlocalise.TimeoutSeconds < 0 {
		return fmt.Errorf("hyperlocalise.timeout_seconds: must be >= 0")
	}

	return nil
}

func (c I18NConfig) validateCache() error {
	if !c.Cache.Enabled {
		return nil
	}
	if strings.TrimSpace(c.Cache.Endpoint) == "" {
		return fmt.Errorf("cache.endpoint: must not be empty")
	}
	if strings.TrimSpace(c.Cache.ProjectKeyEnv) == "" {
		return fmt.Errorf("cache.project_key_env: must not be empty")
	}
	if c.Cache.TimeoutSeconds < 0 {
		return fmt.Errorf("cache.timeout_seconds: must be >= 0")
	}
	return nil
}

// ValidateCloudPathMapping validates a logical Cloud path, without filesystem access.
func ValidateCloudPathMapping(file BucketFileMapping) error {
	if file.CloudPath == "" {
		return nil
	}
	pattern := file.CloudPath
	if strings.TrimSpace(pattern) != pattern || strings.ContainsAny(pattern, "\\:\x00\r\n") {
		return fmt.Errorf("must be a relative slash-separated path")
	}
	for _, segment := range strings.Split(pattern, "/") {
		if segment == "" || segment == "." || segment == ".." {
			return fmt.Errorf("must not contain empty, dot, or parent segments")
		}
	}
	if strings.ContainsAny(strings.ReplaceAll(pattern, "{{source}}", "en"), "{}") || strings.Contains(pattern, "[locale]") {
		return fmt.Errorf("only the {{source}} locale placeholder is supported")
	}
	fromGlob := strings.IndexAny(file.From, "*?[")
	cloudGlob := strings.IndexAny(pattern, "*?[")
	if (fromGlob < 0) != (cloudGlob < 0) || (fromGlob >= 0 && file.From[fromGlob:] != pattern[cloudGlob:]) {
		return fmt.Errorf("must preserve the source glob suffix")
	}
	if getFileSuffix(file.From) != getFileSuffix(pattern) {
		return fmt.Errorf("must preserve the source file extension")
	}
	return nil
}

// ValidateCloudSourcePathLength rejects resolved Cloud identities longer than the API allows.
func ValidateCloudSourcePathLength(path string) error {
	if len(path) > MaxCloudSourcePathLength {
		return fmt.Errorf("exceeds %d characters (got %d)", MaxCloudSourcePathLength, len(path))
	}
	return nil
}
