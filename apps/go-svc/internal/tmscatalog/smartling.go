package tmscatalog

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

const (
	smartlingPageLimit    = 100
	smartlingTMEntryLimit = 500
	smartlingTbxVersion   = "TBXcoreStructV03"
	smartlingGlossaryAPI  = string(tmsapi.SmartlingGlossary)
	smartlingMemoryAPI    = string(tmsapi.SmartlingMemory)
	smartlingJobsAPI      = string(tmsapi.SmartlingJobs)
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

type smartlingSummary struct {
	GlossaryUID          string   `json:"glossaryUid"`
	TranslationMemoryUID string   `json:"translationMemoryUid"`
	Name                 string   `json:"name"`
	GlossaryName         string   `json:"glossaryName"`
	Description          string   `json:"description"`
	SourceLocaleID       string   `json:"sourceLocaleId"`
	LocaleIDs            []string `json:"localeIds"`
}

type smartlingTMEntry struct {
	EntryUID       string `json:"entryUid"`
	SourceText     string `json:"sourceText"`
	SourceLocaleID string `json:"sourceLocaleId"`
	Translations   []struct {
		TargetLocaleID  string `json:"targetLocaleId"`
		TranslationText string `json:"translationText"`
	} `json:"translations"`
}

type smartlingPage[T any] struct {
	TotalCount *int `json:"totalCount"`
	Items      []T  `json:"items"`
}

func (s *smartling) ListGlossaries(ctx context.Context) ([]Resource, error) {
	account, err := s.account(ctx)
	if err != nil {
		return nil, err
	}
	summaries, err := smartlingList[smartlingSummary](ctx, s, smartlingGlossaryAPI+"/accounts/"+url.PathEscape(account)+"/glossaries", nil, smartlingPageLimit)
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
			ExternalID:    memory.TranslationMemoryUID,
			Name:          firstNonBlank(memory.Name, memory.TranslationMemoryUID),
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
	var glossary smartlingSummary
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

// ExportMemory builds TMX from the memory's entries; Smartling's TM API lists
// entries rather than handing back a TMX file.
func (s *smartling) ExportMemory(ctx context.Context, externalID string, maxBytes int64) (Export, error) {
	account, err := s.account(ctx)
	if err != nil {
		return Export{}, err
	}
	memories, err := s.memories(ctx)
	if err != nil {
		return Export{}, err
	}
	var memory *smartlingSummary
	for i := range memories {
		if memories[i].TranslationMemoryUID == externalID {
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
	entries, err := smartlingList[smartlingTMEntry](ctx, s,
		smartlingMemoryAPI+"/accounts/"+url.PathEscape(account)+"/translation-memories/"+url.PathEscape(externalID)+"/entries",
		url.Values{"sourceLocaleId": {memory.SourceLocaleID}}, smartlingTMEntryLimit)
	if err != nil {
		return Export{}, err
	}
	content, err := smartlingTMX(memory.SourceLocaleID, entries, maxBytes)
	if err != nil {
		return Export{}, err
	}
	return Export{Format: "tmx", Content: content}, nil
}

func (s *smartling) memories(ctx context.Context) ([]smartlingSummary, error) {
	account, err := s.account(ctx)
	if err != nil {
		return nil, err
	}
	return smartlingList[smartlingSummary](ctx, s, smartlingMemoryAPI+"/accounts/"+url.PathEscape(account)+"/translation-memories", nil, smartlingPageLimit)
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
	return smartlingListUpTo[T](ctx, s, path, query, limit, 0)
}

// smartlingListUpTo stops at the page that reaches maxItems, when it is above 0.
func smartlingListUpTo[T any](ctx context.Context, s *smartling, path string, query url.Values, limit, maxItems int) ([]T, error) {
	items, err := tmsapi.SmartlingList[T](ctx, s.api, path, tmsapi.List{Query: query, Limit: limit, StopAfter: maxItems})
	return items, refusedBy("Smartling", err)
}

// doData sends a request and decodes the data in Smartling's response envelope.
func (s *smartling) doData(ctx context.Context, method, path string, body any, out any) error {
	return refusedBy("Smartling", s.api.Data(ctx, tmsapi.Request{Method: method, Path: path, JSON: body}, out))
}

// smartlingTMX writes entries as TMX 1.4, stopping once it passes maxBytes.
func smartlingTMX(sourceLocale string, entries []smartlingTMEntry, maxBytes int64) ([]byte, error) {
	var buf bytes.Buffer
	buf.WriteString(xml.Header)
	encoder := xml.NewEncoder(&buf)
	attr := func(name, value string) xml.Attr { return xml.Attr{Name: xml.Name{Local: name}, Value: value} }
	tmx := xml.StartElement{Name: xml.Name{Local: "tmx"}, Attr: []xml.Attr{attr("version", "1.4")}}
	header := xml.StartElement{Name: xml.Name{Local: "header"}, Attr: []xml.Attr{
		attr("creationtool", "hyperlocalise"), attr("creationtoolversion", "1"), attr("segtype", "sentence"),
		attr("adminlang", "en"), attr("srclang", sourceLocale), attr("datatype", "PlainText"), attr("o-tmf", "smartling"),
	}}
	body := xml.StartElement{Name: xml.Name{Local: "body"}}
	seg := xml.StartElement{Name: xml.Name{Local: "seg"}}
	variant := func(locale, text string) error {
		tuv := xml.StartElement{Name: xml.Name{Local: "tuv"}, Attr: []xml.Attr{{Name: xml.Name{Local: "xml:lang"}, Value: locale}}}
		if err := encoder.EncodeToken(tuv); err != nil {
			return err
		}
		if err := encoder.EncodeElement(text, seg); err != nil {
			return err
		}
		return encoder.EncodeToken(tuv.End())
	}
	for _, token := range []xml.Token{tmx, header, header.End(), body} {
		if err := encoder.EncodeToken(token); err != nil {
			return nil, err
		}
	}
	for _, entry := range entries {
		if len(entry.Translations) == 0 {
			continue
		}
		tu := xml.StartElement{Name: xml.Name{Local: "tu"}, Attr: []xml.Attr{attr("tuid", entry.EntryUID)}}
		if err := encoder.EncodeToken(tu); err != nil {
			return nil, err
		}
		if err := variant(firstNonBlank(entry.SourceLocaleID, sourceLocale), entry.SourceText); err != nil {
			return nil, err
		}
		for _, translation := range entry.Translations {
			if err := variant(translation.TargetLocaleID, translation.TranslationText); err != nil {
				return nil, err
			}
		}
		if err := encoder.EncodeToken(tu.End()); err != nil {
			return nil, err
		}
		if err := encoder.Flush(); err != nil {
			return nil, err
		}
		if int64(buf.Len()) > maxBytes {
			return nil, tooLarge("Smartling", maxBytes)
		}
	}
	for _, token := range []xml.Token{body.End(), tmx.End()} {
		if err := encoder.EncodeToken(token); err != nil {
			return nil, err
		}
	}
	if err := encoder.Flush(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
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
