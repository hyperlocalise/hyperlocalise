package promptctx

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const (
	// GuidelinesContextMaxLength is the guideline text budget, in UTF-16 code units
	// (UPLOADED_GUIDELINES_CONTEXT_MAX_LENGTH).
	GuidelinesContextMaxLength = 6000
	// GuidelinesPassageLimit is how many search passages a retrieval asks for.
	GuidelinesPassageLimit = 8
	// GuidelinesMaxLocales: go-svc retrieves once per locale, so larger jobs get
	// locale-independent documents only.
	GuidelinesMaxLocales = 8
	// GuidelineSourceMaxChars caps the file text guideline retrieval reads
	// (FILE_GUIDELINE_SOURCE_MAX_CHARS).
	GuidelineSourceMaxChars = 500_000
	// guidelineQueryMaxChars keeps the query under go-svc's 16,000-byte limit.
	guidelineQueryMaxChars   = 4000
	guidelineRetrieveTimeout = 5 * time.Second
	minGuidelineSectionChars = 200
	// ServiceTokenHeader carries the token go-svc's internal routes check.
	ServiceTokenHeader  = "X-Go-Svc-Research-Token"
	serviceTokenMessage = "go-svc-research"
	untitledGuideline   = "Untitled guideline"
)

// GuidelineDocument is a document go-svc's retrieval returns.
type GuidelineDocument struct {
	ID         string `json:"id"`
	RevisionID string `json:"revisionId"`
	Version    int    `json:"version"`
	Title      string `json:"title"`
	// Locale mirrors Locales when exactly one locale is set.
	Locale    string   `json:"locale,omitempty"`
	Locales   []string `json:"locales"`
	Mandatory bool     `json:"mandatory"`
	// Content is set for mandatory documents only.
	Content string `json:"content,omitempty"`
}

// GuidelinePassage is a search passage of a document.
type GuidelinePassage struct {
	ID         string `json:"id"`
	DocumentID string `json:"documentId"`
	Text       string `json:"text"`
}

// GuidelineRetrieveResult is go-svc's POST /internal/guidelines/retrieve response.
type GuidelineRetrieveResult struct {
	Documents       []GuidelineDocument `json:"documents"`
	Passages        []GuidelinePassage  `json:"passages"`
	SearchAvailable bool                `json:"searchAvailable"`
}

// GuidelineRetrieveRequest is the retrieval's request, without the organization.
type GuidelineRetrieveRequest struct {
	// ProjectID is "" for workspace-wide reads.
	ProjectID string
	// Locales are at most 8; empty asks for documents that apply to every locale only.
	Locales []string
	Query   string
	Limit   int
}

// FormattedGuidelines is guideline text for a prompt (FormattedUploadedGuidelines).
type FormattedGuidelines struct {
	Text string `json:"text"`
	// IncludedDocumentIDs have a section in Text, in prompt order.
	IncludedDocumentIDs         []string `json:"includedDocumentIds"`
	OmittedMandatoryDocumentIDs []string `json:"omittedMandatoryDocumentIds"`
}

func guidelineSectionHeading(document GuidelineDocument) string {
	title := jsTrim(document.Title)
	if title == "" {
		title = untitledGuideline
	}
	if document.Locale != "" {
		return "### " + title + " (" + document.Locale + " only)"
	}
	return "### " + title
}

func omittedMandatoryNotice(count int) string {
	return "### Mandatory guidelines omitted\n" + strconv.Itoa(count) +
		" mandatory guideline document(s) did not fit the context budget and are not included. The mandatory guidelines above are incomplete."
}

// truncateToBudget cuts text to maxChars UTF-16 code units, ending in "..." when it fits.
func truncateToBudget(text string, maxChars int) string {
	if utf16Len(text) <= maxChars {
		return text
	}
	if maxChars < 3 {
		return utf16Prefix(text, maxChars)
	}
	return jsTrimEnd(utf16Prefix(text, maxChars-3)) + "..."
}

// FormatUploadedGuidelines formats retrieved guidelines within maxChars UTF-16 code units
// (formatUploadedGuidelines). Mandatory documents are included whole or omitted, never
// truncated, and omissions are stated in the text. Search passages grouped by document fill the
// rest; passage sections that no longer fit are truncated or dropped.
func FormatUploadedGuidelines(result GuidelineRetrieveResult, maxChars int) FormattedGuidelines {
	passagesByDocument := map[string][]string{}
	for _, passage := range result.Passages {
		passagesByDocument[passage.DocumentID] = append(passagesByDocument[passage.DocumentID], jsTrim(passage.Text))
	}

	formatted := FormattedGuidelines{IncludedDocumentIDs: []string{}, OmittedMandatoryDocumentIDs: []string{}}
	var sections []string
	remaining := maxChars
	separator := func() int {
		if len(sections) > 0 {
			return 2
		}
		return 0
	}
	push := func(section, documentID string) {
		remaining -= separator() + utf16Len(section)
		sections = append(sections, section)
		if documentID != "" {
			formatted.IncludedDocumentIDs = append(formatted.IncludedDocumentIDs, documentID)
		}
	}

	type mandatorySection struct{ id, section string }
	var mandatory []mandatorySection
	mandatoryLength := 0
	for _, document := range result.Documents {
		if !document.Mandatory {
			continue
		}
		body := jsTrim(document.Content)
		if body == "" {
			continue
		}
		section := guidelineSectionHeading(document) + "\n" + body
		if len(mandatory) > 0 {
			mandatoryLength += 2
		}
		mandatoryLength += utf16Len(section)
		mandatory = append(mandatory, mandatorySection{id: document.ID, section: section})
	}
	noticeReserve := 0
	if mandatoryLength > maxChars {
		noticeReserve = utf16Len(omittedMandatoryNotice(len(mandatory))) + 2
	}
	remaining -= noticeReserve
	for _, item := range mandatory {
		if separator()+utf16Len(item.section) > remaining {
			formatted.OmittedMandatoryDocumentIDs = append(formatted.OmittedMandatoryDocumentIDs, item.id)
			continue
		}
		push(item.section, item.id)
	}
	remaining += noticeReserve
	if len(formatted.OmittedMandatoryDocumentIDs) > 0 {
		push(omittedMandatoryNotice(len(formatted.OmittedMandatoryDocumentIDs)), "")
	}

	for _, document := range result.Documents {
		if document.Mandatory {
			continue
		}
		var kept []string
		for _, text := range passagesByDocument[document.ID] {
			if text != "" {
				kept = append(kept, text)
			}
		}
		body := strings.Join(kept, "\n\n")
		if body == "" {
			continue
		}
		heading := guidelineSectionHeading(document)
		available := remaining - separator() - utf16Len(heading) - 1
		if available < minGuidelineSectionChars {
			break
		}
		push(heading+"\n"+truncateToBudget(body, available), document.ID)
	}
	formatted.Text = strings.Join(sections, "\n\n")
	return formatted
}

// GuidelineUse records a document that reached the prompt, or a mandatory one left out
// (UploadedGuidelineUse).
type GuidelineUse struct {
	DocumentID string `json:"documentId"`
	RevisionID string `json:"revisionId"`
	Version    int    `json:"version"`
	Title      string `json:"title"`
	Mandatory  bool   `json:"mandatory"`
	Locale     string `json:"locale,omitempty"`
	Omitted    bool   `json:"omitted,omitempty"`
}

// Guideline retrieval results for GuidelineTrace.Result.
const (
	GuidelineResultOK      = "ok"
	GuidelineResultTimeout = "timeout"
	GuidelineResultFailed  = "failed"
)

// GuidelineTrace describes a retrieval attempt for the job's events (GuidelineRetrievalTrace).
type GuidelineTrace struct {
	LocaleCount            int      `json:"localeCount"`
	Result                 string   `json:"result"`
	ErrorCode              *string  `json:"errorCode"`
	MandatoryIncludedCount int      `json:"mandatoryIncludedCount"`
	MandatoryOmittedCount  int      `json:"mandatoryOmittedCount"`
	PassageCount           int      `json:"passageCount"`
	PassageDocumentCount   int      `json:"passageDocumentCount"`
	SearchAvailable        bool     `json:"searchAvailable"`
	IncludedTitles         []string `json:"includedTitles"`
}

// TranslationGuidelines is what a job's guidelines contribute (TranslationGuidelines).
type TranslationGuidelines struct {
	// Text is the guideline text for the prompt; "" when no guideline applies.
	Text      string         `json:"text"`
	Documents []GuidelineUse `json:"documents"`
	// Trace is nil when no retrieval was attempted.
	Trace *GuidelineTrace `json:"trace"`
}

// GuidelineRetriever retrieves uploaded guidelines; GuidelineClient is the go-svc one.
type GuidelineRetriever interface {
	RetrieveGuidelines(ctx context.Context, organizationID string, request GuidelineRetrieveRequest) (GuidelineRetrieveResult, error)
}

// GuidelineInput is what LoadTranslationGuidelines reads guidelines for.
type GuidelineInput struct {
	OrganizationID string
	ProjectID      string
	TargetLocales  []string
	// SourceText is the text guidelines are searched for, such as GuidelineSourceText of the file.
	SourceText string
}

// GuidelineSourceText is the part of a file's text guideline retrieval reads.
func GuidelineSourceText(source string) string {
	return utf16Prefix(source, GuidelineSourceMaxChars)
}

// LoadTranslationGuidelines loads the uploaded guidelines for a translation
// (loadTranslationGuidelines with loadUploadedGuidelinesContext). enabled is the workspace's
// guidelines entitlement; when false nothing is retrieved. It is best effort: a failed
// retrieval gives no text, with the failure in the trace.
func LoadTranslationGuidelines(ctx context.Context, retriever GuidelineRetriever, enabled bool, input GuidelineInput) TranslationGuidelines {
	if !enabled {
		return TranslationGuidelines{Documents: []GuidelineUse{}}
	}
	locales := []string{}
	if len(input.TargetLocales) <= GuidelinesMaxLocales {
		locales = append(locales, input.TargetLocales...)
	}
	ctx, cancel := context.WithTimeout(ctx, guidelineRetrieveTimeout)
	defer cancel()
	result, err := retriever.RetrieveGuidelines(ctx, input.OrganizationID, GuidelineRetrieveRequest{
		ProjectID: input.ProjectID,
		Locales:   locales,
		Query:     utf16Prefix(input.SourceText, guidelineQueryMaxChars),
		Limit:     GuidelinesPassageLimit,
	})
	if err != nil {
		return TranslationGuidelines{Documents: []GuidelineUse{}, Trace: failedGuidelineTrace(len(locales), err)}
	}
	formatted := FormatUploadedGuidelines(result, GuidelinesContextMaxLength)
	return TranslationGuidelines{
		Text:      formatted.Text,
		Documents: guidelineUses(result, formatted),
		Trace:     guidelineTrace(len(locales), result, formatted),
	}
}

func guidelineUses(result GuidelineRetrieveResult, formatted FormattedGuidelines) []GuidelineUse {
	byID := make(map[string]GuidelineDocument, len(result.Documents))
	for _, document := range result.Documents {
		if _, ok := byID[document.ID]; !ok {
			byID[document.ID] = document
		}
	}
	uses := []GuidelineUse{}
	add := func(id string, omitted bool) {
		document, ok := byID[id]
		if !ok {
			return
		}
		uses = append(uses, GuidelineUse{
			DocumentID: document.ID, RevisionID: document.RevisionID, Version: document.Version,
			Title: document.Title, Mandatory: document.Mandatory, Locale: document.Locale, Omitted: omitted,
		})
	}
	for _, id := range formatted.IncludedDocumentIDs {
		add(id, false)
	}
	for _, id := range formatted.OmittedMandatoryDocumentIDs {
		add(id, true)
	}
	return uses
}

func guidelineTrace(localeCount int, result GuidelineRetrieveResult, formatted FormattedGuidelines) *GuidelineTrace {
	included := map[string]struct{}{}
	for _, id := range formatted.IncludedDocumentIDs {
		included[id] = struct{}{}
	}
	mandatory := map[string]struct{}{}
	byID := map[string]GuidelineDocument{}
	for _, document := range result.Documents {
		if document.Mandatory {
			mandatory[document.ID] = struct{}{}
		}
		if _, ok := byID[document.ID]; !ok {
			byID[document.ID] = document
		}
	}
	trace := &GuidelineTrace{
		LocaleCount:           localeCount,
		Result:                GuidelineResultOK,
		MandatoryOmittedCount: len(formatted.OmittedMandatoryDocumentIDs),
		SearchAvailable:       result.SearchAvailable,
		IncludedTitles:        []string{},
	}
	passageDocuments := map[string]struct{}{}
	for _, passage := range result.Passages {
		_, isMandatory := mandatory[passage.DocumentID]
		_, isIncluded := included[passage.DocumentID]
		if isMandatory || !isIncluded {
			continue
		}
		trace.PassageCount++
		passageDocuments[passage.DocumentID] = struct{}{}
	}
	trace.PassageDocumentCount = len(passageDocuments)
	for _, id := range formatted.IncludedDocumentIDs {
		if _, ok := mandatory[id]; ok {
			trace.MandatoryIncludedCount++
		}
		if document, ok := byID[id]; ok {
			title := jsTrim(document.Title)
			if title == "" {
				title = untitledGuideline
			}
			trace.IncludedTitles = append(trace.IncludedTitles, title)
		}
	}
	return trace
}

func failedGuidelineTrace(localeCount int, err error) *GuidelineTrace {
	trace := &GuidelineTrace{LocaleCount: localeCount, Result: GuidelineResultFailed, IncludedTitles: []string{}}
	var netErr net.Error
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) || (errors.As(err, &netErr) && netErr.Timeout()) {
		trace.Result = GuidelineResultTimeout
		return trace
	}
	var clientErr *GoSvcError
	if errors.As(err, &clientErr) {
		code := clientErr.Code
		trace.ErrorCode = &code
	}
	return trace
}

// ServiceToken is the token go-svc's internal routes accept: an HMAC-SHA256 of a fixed message
// keyed by WORKOS_COOKIE_PASSWORD, hex encoded (mintGoSvcServiceToken).
func ServiceToken(cookiePassword string) string {
	mac := hmac.New(sha256.New, []byte(cookiePassword))
	mac.Write([]byte(serviceTokenMessage))
	return hex.EncodeToString(mac.Sum(nil))
}

// GoSvcError is a failed go-svc call. Code is go-svc's error code, or a client code such as
// "network_error", "http_error" or "invalid_response".
type GoSvcError struct {
	Code   string
	Status int
}

func (e *GoSvcError) Error() string {
	return fmt.Sprintf("go-svc guideline retrieval failed: %s (status %d)", e.Code, e.Status)
}

// GuidelineClient calls go-svc's internal guideline retrieval with service authentication.
type GuidelineClient struct {
	// BaseURL is go-svc's origin, such as https://api.hyperlocalise.com.
	BaseURL string
	// ServiceToken is ServiceToken(WORKOS_COOKIE_PASSWORD).
	ServiceToken string
	// HTTPClient defaults to http.DefaultClient.
	HTTPClient *http.Client
}

type guidelineRetrieveBody struct {
	OrganizationID string   `json:"organizationId"`
	ProjectID      *string  `json:"projectId,omitempty"`
	Locales        []string `json:"locales"`
	Query          string   `json:"query"`
	Limit          int      `json:"limit,omitempty"`
}

// RetrieveGuidelines calls POST /internal/guidelines/retrieve.
func (c *GuidelineClient) RetrieveGuidelines(ctx context.Context, organizationID string, request GuidelineRetrieveRequest) (GuidelineRetrieveResult, error) {
	token := strings.TrimSpace(c.ServiceToken)
	if token == "" {
		return GuidelineRetrieveResult{}, &GoSvcError{Code: "missing_service_token"}
	}
	body := guidelineRetrieveBody{OrganizationID: organizationID, Locales: request.Locales, Query: request.Query, Limit: request.Limit}
	if body.Locales == nil {
		body.Locales = []string{}
	}
	if request.ProjectID != "" {
		projectID := request.ProjectID
		body.ProjectID = &projectID
	}
	payload, err := json.Marshal(body)
	if err != nil {
		return GuidelineRetrieveResult{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(c.BaseURL, "/")+"/internal/guidelines/retrieve", bytes.NewReader(payload))
	if err != nil {
		return GuidelineRetrieveResult{}, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(ServiceTokenHeader, token)
	httpClient := c.HTTPClient
	if httpClient == nil {
		httpClient = http.DefaultClient
	}
	response, err := httpClient.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return GuidelineRetrieveResult{}, ctx.Err()
		}
		return GuidelineRetrieveResult{}, fmt.Errorf("%w: %w", &GoSvcError{Code: "network_error"}, err)
	}
	defer func() { _ = response.Body.Close() }()
	data, err := io.ReadAll(io.LimitReader(response.Body, 8<<20))
	if err != nil {
		return GuidelineRetrieveResult{}, fmt.Errorf("%w: %w", &GoSvcError{Code: "network_error", Status: response.StatusCode}, err)
	}
	if response.StatusCode < 200 || response.StatusCode > 299 || response.StatusCode == http.StatusMultiStatus {
		var envelope struct {
			Error string `json:"error"`
		}
		code := "http_error"
		if json.Unmarshal(data, &envelope) == nil && envelope.Error != "" {
			code = envelope.Error
		}
		return GuidelineRetrieveResult{}, &GoSvcError{Code: code, Status: response.StatusCode}
	}
	var result GuidelineRetrieveResult
	if err := json.Unmarshal(data, &result); err != nil {
		return GuidelineRetrieveResult{}, &GoSvcError{Code: "invalid_response", Status: response.StatusCode}
	}
	return result, nil
}
