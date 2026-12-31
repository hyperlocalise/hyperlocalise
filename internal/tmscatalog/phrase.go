package tmscatalog

import (
	"bytes"
	"context"
	"encoding/xml"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

// Phrase is two products, and the connection's auth mode says which one the
// token is for: OAuth connections reach Phrase TMS (translation memories and
// term bases), API tokens reach Phrase Strings (glossaries, no memories).

const (
	// phraseTMSAPI follows the …/web origin a Phrase TMS connection has.
	phraseTMSAPI            = "/api2"
	phraseOAuthMode         = "oauth"
	phraseExportPoll        = time.Second
	phraseStringsIDSplitter = ":"
)

func newPhrase(credentials Credentials, httpClient HTTPDoer) Provider {
	if strings.EqualFold(strings.TrimSpace(credentials.AuthMode), phraseOAuthMode) {
		baseURL := strings.TrimRight(strings.TrimSpace(credentials.BaseURL), "/") + phraseTMSAPI
		return &phraseTMS{client: phraseClient{tmsapi.NewPhrase(apiConfig(credentials, baseURL, httpClient))}, pollEvery: phraseExportPoll}
	}
	return newPhraseStrings(credentials, httpClient)
}

func newPhraseStrings(credentials Credentials, httpClient HTTPDoer) *phraseStrings {
	return &phraseStrings{client: phraseClient{tmsapi.NewPhrase(apiConfig(credentials, credentials.BaseURL, httpClient))}}
}

type phraseClient struct {
	api *tmsapi.Phrase
}

func (c phraseClient) doJSON(ctx context.Context, method, path string, body any, out any) error {
	return refusedBy("Phrase", c.api.Send(ctx, method, path, body, out))
}

// phraseTMS reads Phrase TMS (api2), whose BaseURL is the …/web origin.
type phraseTMS struct {
	client    phraseClient
	pollEvery time.Duration
}

type phraseTMSResource struct {
	UID         string   `json:"uid"`
	Name        string   `json:"name"`
	SourceLang  string   `json:"sourceLang"`
	TargetLangs []string `json:"targetLangs"`
	Langs       []string `json:"langs"`
}

func phraseTMSList(ctx context.Context, c phraseClient, path string) ([]phraseTMSResource, error) {
	items, err := tmsapi.PhraseTMSList[phraseTMSResource](ctx, c.api, path, tmsapi.List{})
	return items, refusedBy("Phrase", err)
}

func (p *phraseTMS) ListGlossaries(ctx context.Context) ([]Resource, error) {
	termBases, err := phraseTMSList(ctx, p.client, "/v1/termBases")
	if err != nil {
		return nil, err
	}
	resources := make([]Resource, 0, len(termBases))
	for _, termBase := range termBases {
		// Term bases are multilingual with no source language; prefer English.
		source := phraseTermBaseSource(termBase.Langs)
		resource := Resource{ExternalID: termBase.UID, Name: firstNonBlank(termBase.Name, termBase.UID), TargetLocales: []string{}}
		if source != "" {
			resource.SourceLocale = &source
		}
		for _, lang := range termBase.Langs {
			if lang != source {
				resource.TargetLocales = append(resource.TargetLocales, lang)
			}
		}
		resources = append(resources, resource)
	}
	return resources, nil
}

func phraseTermBaseSource(langs []string) string {
	for _, lang := range langs {
		if lang == "en" || strings.HasPrefix(strings.ToLower(lang), "en_") || strings.HasPrefix(strings.ToLower(lang), "en-") {
			return lang
		}
	}
	if len(langs) > 0 {
		return langs[0]
	}
	return ""
}

func (p *phraseTMS) ListMemories(ctx context.Context) ([]Resource, error) {
	memories, err := phraseTMSList(ctx, p.client, "/v1/transMemories")
	if err != nil {
		return nil, err
	}
	resources := make([]Resource, 0, len(memories))
	for _, memory := range memories {
		resource := Resource{ExternalID: memory.UID, Name: firstNonBlank(memory.Name, memory.UID), TargetLocales: nonNil(memory.TargetLangs)}
		if memory.SourceLang != "" {
			source := memory.SourceLang
			resource.SourceLocale = &source
		}
		resources = append(resources, resource)
	}
	return resources, nil
}

func (p *phraseTMS) ExportGlossary(ctx context.Context, externalID string, maxBytes int64) (Export, error) {
	// Asking for JSON makes Phrase answer 406 or wrap the file.
	res, err := p.client.api.Do(ctx, tmsapi.Request{
		Method: http.MethodGet, Path: "/v1/termBases/" + url.PathEscape(externalID) + "/export", Query: url.Values{"format": {"Tbx"}},
	})
	if err != nil {
		return Export{}, refusedBy("Phrase", err)
	}
	defer func() { _ = res.Body.Close() }()
	content, err := readExportFile(res, "Phrase", maxBytes)
	return Export{Format: "tbx", Content: content}, err
}

// ExportMemory starts Phrase TMS's async TMX export for every target language
// and downloads it once ready.
func (p *phraseTMS) ExportMemory(ctx context.Context, externalID string, maxBytes int64) (Export, error) {
	var memory phraseTMSResource
	if err := p.client.doJSON(ctx, http.MethodGet, "/v1/transMemories/"+url.PathEscape(externalID), nil, &memory); err != nil {
		return Export{}, err
	}
	if len(memory.TargetLangs) == 0 {
		return Export{}, &ProviderError{Status: http.StatusUnprocessableEntity, Message: "This Phrase translation memory has no target languages"}
	}
	exportID, err := p.client.api.StartMemoryExport(ctx, externalID, memory.TargetLangs)
	if err != nil {
		return Export{}, refusedBy("Phrase", err)
	}
	for {
		res, err := p.client.api.MemoryExport(ctx, exportID)
		if err != nil {
			return Export{}, refusedBy("Phrase", err)
		}
		if res != nil {
			defer func() { _ = res.Body.Close() }()
			content, err := readExportFile(res, "Phrase", maxBytes)
			return Export{Format: "tmx", Content: content}, err
		}
		if err := tmsapi.Sleep(ctx, p.pollEvery); err != nil {
			return Export{}, err
		}
	}
}

// phraseStrings reads Phrase Strings (v2), whose glossaries belong to accounts.
// An external ID is "accountID:glossaryID".
type phraseStrings struct {
	client phraseClient
}

type phraseStringsGlossary struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Projects []struct {
		ID string `json:"id"`
	} `json:"projects"`
	Spaces []struct {
		ID string `json:"id"`
	} `json:"spaces"`
	TermsCount *int   `json:"terms_count"`
	CreatedAt  string `json:"created_at"`
}

type phraseStringsTerm struct {
	ID           string `json:"id"`
	Term         string `json:"term"`
	Description  string `json:"description"`
	Translations []struct {
		LocaleCode string `json:"locale_code"`
		Content    string `json:"content"`
	} `json:"translations"`
}

func phraseStringsList[T any](ctx context.Context, c phraseClient, path string) ([]T, error) {
	return phraseStringsQuery[T](ctx, c, path, nil)
}

func phraseStringsQuery[T any](ctx context.Context, c phraseClient, path string, query url.Values) ([]T, error) {
	items, err := tmsapi.PhraseList[T](ctx, c.api, path, tmsapi.List{Query: query})
	return items, refusedBy("Phrase", err)
}

func (p *phraseStrings) ListGlossaries(ctx context.Context) ([]Resource, error) {
	accounts, err := phraseStringsList[struct {
		ID string `json:"id"`
	}](ctx, p.client, "/accounts")
	if err != nil {
		return nil, err
	}
	sources := map[string]string{}
	resources := []Resource{}
	for _, account := range accounts {
		glossaries, err := phraseStringsList[phraseStringsGlossary](ctx, p.client, "/accounts/"+url.PathEscape(account.ID)+"/glossaries")
		if err != nil {
			return nil, err
		}
		for _, glossary := range glossaries {
			resource := Resource{
				ExternalID:    account.ID + phraseStringsIDSplitter + glossary.ID,
				Name:          firstNonBlank(glossary.Name, glossary.ID),
				TargetLocales: []string{},
			}
			if source := p.sourceLocale(ctx, glossary, sources); source != "" {
				resource.SourceLocale = &source
			}
			resources = append(resources, resource)
		}
	}
	return resources, nil
}

// ListMemories is empty: Phrase Strings has no translation memories.
func (p *phraseStrings) ListMemories(context.Context) ([]Resource, error) {
	return []Resource{}, nil
}

func (p *phraseStrings) ExportMemory(context.Context, string, int64) (Export, error) {
	return Export{}, &ProviderError{Status: http.StatusUnprocessableEntity, Message: "Phrase Strings has no translation memories. Connect Phrase TMS to import them."}
}

// ExportGlossary builds TBX from the glossary's terms; Phrase Strings has no
// glossary file export.
func (p *phraseStrings) ExportGlossary(ctx context.Context, externalID string, maxBytes int64) (Export, error) {
	accountID, glossaryID, ok := strings.Cut(externalID, phraseStringsIDSplitter)
	if !ok || accountID == "" || glossaryID == "" {
		return Export{}, &ProviderError{Status: http.StatusBadRequest, Message: "That Phrase glossary ID is not valid"}
	}
	glossaryPath := "/accounts/" + url.PathEscape(accountID) + "/glossaries/" + url.PathEscape(glossaryID)
	var glossary phraseStringsGlossary
	if err := p.client.doJSON(ctx, http.MethodGet, glossaryPath, nil, &glossary); err != nil {
		return Export{}, err
	}
	terms, err := phraseStringsList[phraseStringsTerm](ctx, p.client, glossaryPath+"/terms")
	if err != nil {
		return Export{}, err
	}
	source := p.sourceLocale(ctx, glossary, map[string]string{})
	if source == "" {
		source = "en"
	}
	content, err := phraseTBX(source, terms, maxBytes)
	return Export{Format: "tbx", Content: content}, err
}

// sourceLocale is the default locale of the glossary's first linked project,
// the language its terms are written in. Empty when no project says.
func (p *phraseStrings) sourceLocale(ctx context.Context, glossary phraseStringsGlossary, cache map[string]string) string {
	for _, project := range glossary.Projects {
		if source, ok := cache[project.ID]; ok {
			return source
		}
		locales, err := phraseStringsList[struct {
			Code    string `json:"code"`
			Default bool   `json:"default"`
		}](ctx, p.client, "/projects/"+url.PathEscape(project.ID)+"/locales")
		if err != nil {
			continue
		}
		for _, locale := range locales {
			if locale.Default {
				cache[project.ID] = locale.Code
				return locale.Code
			}
		}
	}
	return ""
}

// phraseTBX writes Phrase Strings terms as TBX-Basic: one termEntry per term,
// the term itself in the source language and each translation beside it.
func phraseTBX(sourceLocale string, terms []phraseStringsTerm, maxBytes int64) ([]byte, error) {
	var buf bytes.Buffer
	buf.WriteString(xml.Header)
	encoder := xml.NewEncoder(&buf)
	name := func(local string) xml.Name { return xml.Name{Local: local} }
	lang := func(locale string) xml.Attr { return xml.Attr{Name: name("xml:lang"), Value: locale} }
	martif := xml.StartElement{Name: name("martif"), Attr: []xml.Attr{{Name: name("type"), Value: "TBX-Basic"}, lang(sourceLocale)}}
	text := xml.StartElement{Name: name("text")}
	body := xml.StartElement{Name: name("body")}
	langSet := func(locale, term string) error {
		start := xml.StartElement{Name: name("langSet"), Attr: []xml.Attr{lang(locale)}}
		tig := xml.StartElement{Name: name("tig")}
		if err := encoder.EncodeToken(start); err != nil {
			return err
		}
		if err := encoder.EncodeToken(tig); err != nil {
			return err
		}
		if err := encoder.EncodeElement(term, xml.StartElement{Name: name("term")}); err != nil {
			return err
		}
		if err := encoder.EncodeToken(tig.End()); err != nil {
			return err
		}
		return encoder.EncodeToken(start.End())
	}
	for _, token := range []xml.Token{martif, text, body} {
		if err := encoder.EncodeToken(token); err != nil {
			return nil, err
		}
	}
	for _, term := range terms {
		if strings.TrimSpace(term.Term) == "" {
			continue
		}
		entry := xml.StartElement{Name: name("termEntry"), Attr: []xml.Attr{{Name: name("id"), Value: term.ID}}}
		if err := encoder.EncodeToken(entry); err != nil {
			return nil, err
		}
		if description := strings.TrimSpace(term.Description); description != "" {
			if err := encoder.EncodeElement(description, xml.StartElement{Name: name("descrip"), Attr: []xml.Attr{{Name: name("type"), Value: "definition"}}}); err != nil {
				return nil, err
			}
		}
		if err := langSet(sourceLocale, term.Term); err != nil {
			return nil, err
		}
		for _, translation := range term.Translations {
			if strings.TrimSpace(translation.Content) == "" || translation.LocaleCode == sourceLocale {
				continue
			}
			if err := langSet(translation.LocaleCode, translation.Content); err != nil {
				return nil, err
			}
		}
		if err := encoder.EncodeToken(entry.End()); err != nil {
			return nil, err
		}
		if err := encoder.Flush(); err != nil {
			return nil, err
		}
		if int64(buf.Len()) > maxBytes {
			return nil, tooLarge("Phrase", maxBytes)
		}
	}
	for _, token := range []xml.Token{body.End(), text.End(), martif.End()} {
		if err := encoder.EncodeToken(token); err != nil {
			return nil, err
		}
	}
	if err := encoder.Flush(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
