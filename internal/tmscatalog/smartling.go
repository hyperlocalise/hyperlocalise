package tmscatalog

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

const (
	smartlingTbxVersion = "TBXcoreStructV03"
	smartlingJobsAPI    = string(tmsapi.SmartlingJobs)
)

// ErrAccountRequired means Smartling's account UID is neither on the
// credential nor discoverable from a synced project.
var ErrAccountRequired = errors.New("tmscatalog: the Smartling account UID is unknown")

// smartling talks to Smartling's REST APIs. Glossaries and memories belong to
// an account, so every call needs its UID: from the credential, or resolved
// once from a project the workspace has synced.
type smartling struct {
	credentials Credentials
	api         *tmsapi.Smartling
	accountUID  string
}

func newSmartling(credentials Credentials, httpClient HTTPDoer) *smartling {
	return &smartling{
		credentials: credentials,
		api:         tmsapi.NewSmartling(apiConfig(credentials, credentials.BaseURL, httpClient)),
		accountUID:  strings.TrimSpace(credentials.AccountID),
	}
}

type smartlingGlossary struct {
	GlossaryUID  string   `json:"glossaryUid"`
	Name         string   `json:"name"`
	GlossaryName string   `json:"glossaryName"`
	Description  string   `json:"description"`
	LocaleIDs    []string `json:"localeIds"`
}

type smartlingPage[T any] struct {
	TotalCount *int `json:"totalCount"`
	Items      []T  `json:"items"`
}

func (s *smartling) ListGlossaries(ctx context.Context) ([]Resource, error) {
	summaries, err := s.glossaries(ctx)
	if err != nil {
		return nil, err
	}
	resources := make([]Resource, 0, len(summaries))
	for _, summary := range summaries {
		name := firstNonBlank(summary.Name, summary.GlossaryName, summary.GlossaryUID)
		// Smartling glossaries have no source language, only the locales they cover.
		resources = append(resources, Resource{
			ExternalID:    summary.GlossaryUID,
			Name:          name,
			TargetLocales: nonNil(summary.LocaleIDs),
		})
	}
	return resources, nil
}

func (s *smartling) ListMemories(ctx context.Context) ([]Resource, error) {
	memories, err := s.memories(ctx)
	if err != nil {
		return nil, err
	}
	resources := make([]Resource, 0, len(memories))
	for _, memory := range memories {
		resource := Resource{
			ExternalID:    memory.UID,
			Name:          firstNonBlank(memory.Name, memory.UID),
			TargetLocales: []string{},
		}
		if memory.SourceLocaleID != "" {
			source := memory.SourceLocaleID
			resource.SourceLocale = &source
		}
		for _, locale := range memory.LocaleIDs {
			if locale != memory.SourceLocaleID {
				resource.TargetLocales = append(resource.TargetLocales, locale)
			}
		}
		resources = append(resources, resource)
	}
	return resources, nil
}

// ExportGlossary uses Smartling's own TBX download. It returns up to the first
// 5,000 entries, the most one download request pages.
func (s *smartling) ExportGlossary(ctx context.Context, externalID string, maxBytes int64) (Export, error) {
	account, err := s.account(ctx)
	if err != nil {
		return Export{}, err
	}
	var glossary smartlingGlossary
	if err := s.api.Glossary(ctx, account, externalID, &glossary); err != nil {
		return Export{}, refusedBy("Smartling", err)
	}
	if len(glossary.LocaleIDs) == 0 {
		return Export{}, &ProviderError{Status: http.StatusUnprocessableEntity, Message: "This Smartling glossary has no languages to export"}
	}
	res, err := s.api.ExportGlossary(ctx, account, externalID, tmsapi.SmartlingGlossaryExport{
		Format: "TBX", TBXVersion: smartlingTbxVersion, Locales: glossary.LocaleIDs,
	})
	if err != nil {
		return Export{}, refusedBy("Smartling", err)
	}
	defer func() { _ = res.Body.Close() }()
	content, err := readExportFile(res, "Smartling", maxBytes)
	if err != nil {
		return Export{}, err
	}
	return Export{Format: "tbx", Content: content}, nil
}

// ExportMemory uses the TMX file that Smartling builds of the whole memory. It
// waits for the file as long as ctx allows.
func (s *smartling) ExportMemory(ctx context.Context, externalID string, maxBytes int64) (Export, error) {
	account, err := s.account(ctx)
	if err != nil {
		return Export{}, err
	}
	memories, err := s.memories(ctx)
	if err != nil {
		return Export{}, err
	}
	var memory *tmsapi.SmartlingMemory
	for i := range memories {
		if memories[i].UID == externalID {
			memory = &memories[i]
			break
		}
	}
	if memory == nil {
		return Export{}, &ProviderError{Status: http.StatusNotFound, Message: "That Smartling translation memory no longer exists"}
	}
	if memory.SourceLocaleID == "" {
		return Export{}, &ProviderError{Status: http.StatusUnprocessableEntity, Message: "This Smartling translation memory has no source language"}
	}
	stringCount := 0
	if memory.StringCount != nil {
		stringCount = *memory.StringCount
	}
	res, err := s.api.ExportMemory(ctx, account, tmsapi.SmartlingMemoryStrings{
		MemoryUID: externalID, SourceLocale: memory.SourceLocaleID,
	}, tmsapi.SmartlingMemoryExport{StringCount: stringCount})
	if err != nil {
		return Export{}, refusedBy("Smartling", err)
	}
	if res == nil {
		return Export{Format: "tmx", Content: tmsapi.SmartlingEmptyTMX(memory.SourceLocaleID)}, nil
	}
	defer func() { _ = res.Body.Close() }()
	content, err := readExportFile(res, "Smartling", maxBytes)
	if err != nil {
		return Export{}, err
	}
	return Export{Format: "tmx", Content: content}, nil
}

func (s *smartling) glossaries(ctx context.Context) ([]smartlingGlossary, error) {
	account, err := s.account(ctx)
	if err != nil {
		return nil, err
	}
	glossaries, err := tmsapi.SmartlingGlossarySearch[smartlingGlossary](ctx, s.api, account, "", tmsapi.List{})
	return glossaries, refusedBy("Smartling", err)
}

func (s *smartling) memories(ctx context.Context) ([]tmsapi.SmartlingMemory, error) {
	account, err := s.account(ctx)
	if err != nil {
		return nil, err
	}
	memories, err := s.api.Memories(ctx, account)
	return memories, refusedBy("Smartling", err)
}

// account resolves the account UID from a synced project when the credential
// doesn't carry it.
func (s *smartling) account(ctx context.Context) (string, error) {
	if s.accountUID != "" {
		return s.accountUID, nil
	}
	projectID := strings.TrimSpace(s.credentials.ProjectID)
	if projectID == "" {
		return "", ErrAccountRequired
	}
	var project struct {
		AccountUID string `json:"accountUid"`
	}
	if err := s.api.Project(ctx, projectID, &project); err != nil {
		return "", refusedBy("Smartling", err)
	}
	if strings.TrimSpace(project.AccountUID) == "" {
		return "", ErrAccountRequired
	}
	s.accountUID = strings.TrimSpace(project.AccountUID)
	return s.accountUID, nil
}

func smartlingList[T any](ctx context.Context, s *smartling, path string, query url.Values, limit int) ([]T, error) {
	items, err := tmsapi.SmartlingList[T](ctx, s.api, path, tmsapi.List{Query: query, Limit: limit})
	return items, refusedBy("Smartling", err)
}

// doData sends a request and decodes the data in Smartling's response envelope.
func (s *smartling) doData(ctx context.Context, method, path string, body any, out any) error {
	return refusedBy("Smartling", s.api.Data(ctx, tmsapi.Request{Method: method, Path: path, JSON: body}, out))
}

func tooLarge(provider string, maxBytes int64) error {
	return &ProviderError{Status: http.StatusRequestEntityTooLarge, Message: fmt.Sprintf("The %s export is larger than %d MB", provider, maxBytes>>20)}
}

func firstNonBlank(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

func nonNil(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}
