package main

import (
	"fmt"
	"strings"

	"github.com/google/uuid"
)

// memoryMatchSchemaVersion is the version of the request the web app sends. Bump it, and keep
// reading the old one until the web app no longer sends it, when the request changes shape.
const memoryMatchSchemaVersion = 1

const (
	// maxTexts bounds one invocation; the web app sends far fewer texts, as a synchronous Lambda
	// response is limited to 6 MB. The number of memories has no limit of its own: a project can
	// attach any number, and the web app sends them all, so refusing some would cost it matches.
	maxTexts     = 20_000
	maxLocaleLen = 64
)

// memoryMatchRequest asks for the closest approved entry of these memories, for one locale pair,
// to each source text. It is the payload of a synchronous (RequestResponse) invocation.
type memoryMatchRequest struct {
	SchemaVersion int      `json:"schemaVersion"`
	MemoryIDs     []string `json:"memoryIds"`
	SourceLocale  string   `json:"sourceLocale"`
	TargetLocale  string   `json:"targetLocale"`
	SourceTexts   []string `json:"sourceTexts"`
	// AfterID and ThroughID, when set, match only the entries with an id after AfterID and up to
	// ThroughID: a range of the scope's slices, which the caller cuts on slice boundaries.
	AfterID   string `json:"afterId,omitempty"`
	ThroughID string `json:"throughId,omitempty"`
	// The workspace, project and task the match is for. They are only logged, so a request
	// without them, from an older web app, is still valid.
	OrganizationID string `json:"organizationId,omitempty"`
	ProjectID      string `json:"projectId,omitempty"`
	JobID          string `json:"jobId,omitempty"`
}

// memoryMatchResult is a text's best score, 0 to 100, and the normalized entry text that reached
// it (null when none did).
type memoryMatchResult struct {
	Score          int     `json:"score"`
	NormalizedText *string `json:"normalizedText"`
}

// memoryMatchResponse has one result per requested text, in the order they were sent.
type memoryMatchResponse struct {
	Matches []memoryMatchResult `json:"matches"`
}

func (request memoryMatchRequest) validate() error {
	if request.SchemaVersion != memoryMatchSchemaVersion {
		return fmt.Errorf("unsupported schemaVersion %d", request.SchemaVersion)
	}
	for _, id := range request.MemoryIDs {
		if _, err := uuid.Parse(id); err != nil {
			return fmt.Errorf("invalid memoryIds")
		}
	}
	for _, id := range []string{request.AfterID, request.ThroughID} {
		if id == "" {
			continue
		}
		if _, err := uuid.Parse(id); err != nil {
			return fmt.Errorf("invalid entry range")
		}
	}
	if !validLocale(request.SourceLocale) {
		return fmt.Errorf("invalid sourceLocale")
	}
	if !validLocale(request.TargetLocale) {
		return fmt.Errorf("invalid targetLocale")
	}
	if len(request.SourceTexts) > maxTexts {
		return fmt.Errorf("at most %d sourceTexts", maxTexts)
	}
	return nil
}

func validLocale(locale string) bool {
	return locale != "" && len(locale) <= maxLocaleLen && strings.TrimSpace(locale) == locale
}
