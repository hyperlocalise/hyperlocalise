package pipeline

import (
	"encoding/json"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
)

// RunPlan is what prepare worked out from the job and its project, saved on the run
// (file_translation_runs.plan) so finish saves the results and builds the files the same way
// without reading it all again.
type RunPlan struct {
	ProjectID string `json:"projectId"`
	// The job's source file, as stored.
	SourceFileID   string `json:"sourceFileId"`
	SourceFilename string `json:"sourceFilename"`
	// RepositorySourcePath is the project file the job translates ("" for a file uploaded to
	// the job alone). Only then are results saved to the project.
	RepositorySourcePath string `json:"repositorySourcePath,omitempty"`
	// RepositorySourceFileID is that project file's ID, for the logs. Runs planned before it was
	// added have none.
	RepositorySourceFileID string `json:"repositorySourceFileId,omitempty"`
	Branch                 string `json:"branch,omitempty"`
	FileFormat             string `json:"fileFormat"`
	// ImportSettings are the project file's import settings, as the parser takes them.
	ImportSettings json.RawMessage `json:"importSettings,omitempty"`
	TargetLocales  []string        `json:"targetLocales"`
	// LocaleModels is the model of each language that does not use the run's own. The chunk Lambda
	// reads it in SQL.
	LocaleModels map[string]string `json:"localeModels,omitempty"`
	// Metadata is the job's metadata (instructions, model choice, auto-retry attempt).
	Metadata                map[string]string            `json:"metadata,omitempty"`
	IgnoreTranslationMemory bool                         `json:"ignoreTranslationMemory,omitempty"`
	Pretranslation          nativeproject.Pretranslation `json:"pretranslation"`
	PlaceholderPatterns     []string                     `json:"placeholderPatterns,omitempty"`
	// MemoryIDs are the project's attached memories, in search order.
	MemoryIDs []string `json:"memoryIds,omitempty"`
	// FailedLocales failed during prepare (none of their strings were planned).
	FailedLocales []string `json:"failedLocales,omitempty"`
	// Metered is the prepare message's, for the charge at finish.
	Metered bool `json:"metered,omitempty"`
	// Prepare's own model use (none today), added to the chunks' at finish.
	InputTokens  int `json:"inputTokens,omitempty"`
	OutputTokens int `json:"outputTokens,omitempty"`
}

// ModelFor is the model that translates a language of a run whose own model is runModel.
func (p RunPlan) ModelFor(locale, runModel string) string {
	if model := p.LocaleModels[locale]; model != "" {
		return model
	}
	return runModel
}
