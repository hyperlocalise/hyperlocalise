package main

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"os"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/hyperlocalise/hyperlocalise/internal/experiment"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/ota"
	"golang.org/x/text/language"
)

const maxValidateSegmentBodyBytes = 512 << 10 // 512 KiB

const dependencyHealthTimeout = time.Second

type healthPinger interface {
	Ping(context.Context) error
}

type valkeyHealthClient interface {
	healthPinger
	Close()
}

type dependencyHealth struct {
	Status      string   `json:"status"`
	RoundtripMS *float64 `json:"roundtrip_ms,omitempty"`
}

type validateSegmentRequest struct {
	SourceText    string   `json:"sourceText"`
	TargetText    string   `json:"targetText"`
	SourcePath    string   `json:"sourcePath"`
	MaxLength     int      `json:"maxLength"`
	Modes         []string `json:"modes,omitempty"`
	TargetLocale  string   `json:"targetLocale,omitempty"`
	AcceptedWords []string `json:"acceptedWords,omitempty"`
	// CaseSensitiveWords are accepted only as written. They may also be in
	// AcceptedWords; this list wins.
	CaseSensitiveWords []string `json:"caseSensitiveWords,omitempty"`
	MessageFormat      string   `json:"messageFormat,omitempty"`
	// PlaceholderPatterns are the file's custom placeholder regular expressions.
	PlaceholderPatterns []string `json:"placeholderPatterns,omitempty"`
	// CustomChecks are the project's own rules for the target locale.
	CustomChecks []segmentvalidate.CustomCheck `json:"customChecks,omitempty"`
	// AllowedTerms are the glossary's target terms, and Instructions the project's. The stray text
	// check leaves alone what they hold.
	AllowedTerms []string `json:"allowedTerms,omitempty"`
	Instructions string   `json:"instructions,omitempty"`
}

type validateSegmentResponse struct {
	Checks       []segmentvalidate.Check `json:"checks"`
	SkippedModes []string                `json:"skippedModes,omitempty"`
}

type handler struct {
	validate     func(segmentvalidate.Request) []segmentvalidate.Check
	spellChecker SpellChecker
	ofrep        *experiment.OFREPHandler
	ota          *ota.Handler
	research     researchService
	gsc          gscService
	objects      *objectstore.Registry
	// storedFiles reads and writes stored_files bytes in Vercel Blob or object storage.
	storedFiles           *storedFileService
	guidelines            *guidelines.Service
	dictionaries          *dictionaryAPI
	glossaries            *glossaryAPI
	memories              *memoryAPI
	qaReports             *qaReportAPI
	teams                 *teamAPI
	members               *memberAPI
	workspaceSettings     *workspaceSettingsAPI
	sampleWorkspace       *sampleWorkspaceAPI
	sessionOrganizations  *sessionOrganizationsAPI
	sessionAccount        *sessionAccountAPI
	sessionOnboarding     *sessionOnboardingAPI
	irisGeneration        *irisGenerationAPI
	apiKeys               *apiKeyAPI
	connectedAgents       *connectedAgentAPI
	userSessions          *userSessionAPI
	settings              *settingsAPI
	issueSheets           *issueSheetAPI
	notifications         *notificationsAPI
	activityLogs          *activityLogAPI
	billing               *billingAPI
	activityLog           activityLogPublisher
	contentEditor         *editorCatAPI
	projects              *projectAPI
	conversations         *conversationAPI
	automations           *automationAPI
	overview              *overviewAPI
	publicJobs            *publicJobsAPI
	publicJobWrites       *publicJobWritesAPI
	publicFiles           *publicFilesAPI
	publicMemory          *publicMemoryAPI
	workspace             *workspaceAPI
	reports               *reportingAPI
	localisationAudits    *localisationAuditReadsAPI
	autumn                *autumn.Client
	deepAudits            deepAuditStarter
	uxAudits              uxAuditStarter
	evalQueue             evals.Publisher
	knowledgeMemories     *knowledgeMemoryAPI
	guidelineDocuments    *guidelineDocumentAPI
	guidelineCheck        *guidelineCheckAPI
	guidelineRetrieve     *guidelineRetrieveAPI
	pipes                 *pipesAPI
	workspaceIntegrations *workspaceIntegrationsAPI
	gitlabEgress          *gitlabEgressAPI
	valkey                valkeyHealthClient
	overviewCache         dictionaryWordsCache
	researchCache         domainResearchCache
	postgres              healthPinger
	// meter is nil when the billing service is not configured.
	meter meterAuthorizer
}

func newHandler() *handler {
	return &handler{
		validate:     segmentvalidate.ValidateSegment,
		spellChecker: NoopSpellChecker{},
		gsc:          liveGscService{},
	}
}

func registerRoutes(mux *http.ServeMux, h *handler, verifier SessionVerifier) {
	registerStoredFileRoutes(mux, h)
	registerMeterRoutes(mux, h.meter)
	if h.dictionaries != nil {
		h.dictionaries.register(mux, verifier)
	}
	if h.glossaries != nil {
		h.glossaries.register(mux, verifier)
	}
	if h.memories != nil {
		h.memories.register(mux, verifier)
	}
	if h.qaReports != nil {
		h.qaReports.register(mux, verifier)
	}
	if h.issueSheets != nil {
		h.issueSheets.register(mux, verifier)
		h.issueSheets.registerOrgRoutes(mux, verifier)
	}
	if h.notifications != nil {
		h.notifications.register(mux, verifier)
	}
	if h.teams != nil {
		h.teams.register(mux, verifier)
	}
	if h.members != nil {
		h.members.register(mux, verifier)
	}
	if h.workspaceSettings != nil {
		h.workspaceSettings.register(mux, verifier)
	}
	if h.sampleWorkspace != nil {
		h.sampleWorkspace.register(mux, verifier)
	}
	if h.sessionOrganizations != nil {
		h.sessionOrganizations.register(mux, verifier)
	}
	if h.sessionAccount != nil {
		h.sessionAccount.register(mux, verifier)
	}
	if h.sessionOnboarding != nil {
		h.sessionOnboarding.register(mux, verifier)
	}
	if h.irisGeneration != nil {
		h.irisGeneration.register(mux, verifier)
	}
	if h.apiKeys != nil {
		h.apiKeys.register(mux, verifier)
	}
	if h.connectedAgents != nil {
		h.connectedAgents.register(mux, verifier)
	}
	if h.userSessions != nil {
		h.userSessions.register(mux, verifier)
	}
	if h.settings != nil {
		h.settings.register(mux, verifier)
	}
	if h.activityLogs != nil {
		h.activityLogs.register(mux, verifier)
	}
	if h.billing != nil {
		h.billing.register(mux, verifier)
	}
	if h.contentEditor != nil {
		h.contentEditor.register(mux, verifier)
		h.contentEditor.registerInternal(mux)
		h.contentEditor.registerFigmaPlugin(mux)
	}
	if h.projects != nil {
		h.projects.register(mux, verifier)
		h.projects.registerInternal(mux)
	}
	if h.conversations != nil {
		h.conversations.register(mux, verifier)
	}
	if h.automations != nil {
		h.automations.register(mux, verifier)
	}
	if h.overview != nil {
		h.overview.register(mux, verifier)
	}
	if h.publicJobs != nil {
		h.publicJobs.register(mux)
	}
	if h.publicJobWrites != nil {
		h.publicJobWrites.register(mux)
	}
	if h.publicFiles != nil {
		h.publicFiles.register(mux)
	}
	if h.publicMemory != nil {
		h.publicMemory.register(mux)
	}
	if h.workspace != nil {
		h.registerDomainResearch(mux, verifier)
		h.registerDomainSearchConsole(mux, verifier)
		h.registerHyperlab(mux, verifier)
		newEvalAPI(h.workspace.pool, h.evalQueue).register(mux, verifier, h)
		(&linkedDomainAPI{workspace: h.workspace, research: h.research, autumn: h.autumn, deepAudits: h.deepAudits}).register(mux, verifier)
		newUXAuditAPI(h.workspace, h.uxAudits, h.irisGeneration).register(mux, verifier)
	}
	if h.reports != nil {
		h.reports.register(mux, verifier)
		h.reports.registerInternal(mux)
	}
	if h.localisationAudits != nil {
		h.localisationAudits.registerInternal(mux)
	}
	if h.pipes != nil {
		h.pipes.register(mux, verifier)
		h.pipes.registerInternalIssues(mux)
	}
	if h.gitlabEgress != nil {
		h.gitlabEgress.register(mux, verifier)
	}
	if h.workspaceIntegrations != nil {
		h.workspaceIntegrations.register(mux, verifier)
	}
	if h.guidelineDocuments != nil {
		h.guidelineDocuments.register(mux, verifier)
		mux.HandleFunc("POST /internal/guidelines/sweep", func(w http.ResponseWriter, r *http.Request) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
				return
			}
			if !requireServerCallToken(w, r) {
				return
			}
			h.guidelineDocuments.sweep(w, r)
		})
		mux.HandleFunc("POST /internal/guidelines/sources/sweep", func(w http.ResponseWriter, r *http.Request) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
				return
			}
			if !requireServerCallToken(w, r) {
				return
			}
			h.guidelineDocuments.sweepSources(w, r)
		})
	}
	if h.guidelineCheck != nil {
		h.guidelineCheck.register(mux, verifier)
		mux.HandleFunc("POST /internal/guidelines/check", func(w http.ResponseWriter, r *http.Request) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
				return
			}
			if !requireServerCallToken(w, r) {
				return
			}
			h.guidelineCheck.internalCheck(w, r)
		})
		mux.HandleFunc("POST /internal/guidelines/explain", func(w http.ResponseWriter, r *http.Request) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
				return
			}
			if !requireServerCallToken(w, r) {
				return
			}
			h.guidelineCheck.internalExplain(w, r)
		})
	}
	if h.guidelineRetrieve != nil {
		mux.HandleFunc("POST /internal/guidelines/retrieve", func(w http.ResponseWriter, r *http.Request) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
				return
			}
			if !requireServerCallToken(w, r) {
				return
			}
			h.guidelineRetrieve.internalRetrieve(w, r)
		})
	}
	validate := authMiddleware(verifier)(http.HandlerFunc(h.validateSegment))
	editorExport := authMiddleware(verifier)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		h.serializeEditorFilteredExport(w, r)
	}))
	mux.HandleFunc("GET /health", h.health)
	mux.Handle("POST /v1/validate/segment", validate)
	// Background QA workflows have no user session. Only the trusted server may
	// invoke this stateless validator; it never loads customer data itself.
	mux.HandleFunc("POST /internal/qa/validate-segment", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" || !requireServerCallToken(w, r) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
			}
			return
		}
		h.validateSegment(w, r)
	})
	// The QA scan runs a page's strings through the project's own rules here: the QA CLI it uses
	// for the built-in checks is a pinned release that may not know them.
	mux.HandleFunc("POST /internal/qa/custom-checks", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
			writeUnauthorized(w, "service authentication unavailable")
			return
		}
		if !requireServerCallToken(w, r) {
			return
		}
		h.runCustomChecks(w, r)
	})
	// The QA workflow asks go-svc to score a finishing scan; go-svc is the only MQM scorer.
	mux.HandleFunc("POST /internal/qa/score", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
			writeUnauthorized(w, "service authentication unavailable")
			return
		}
		if !requireServerCallToken(w, r) {
			return
		}
		if h.qaReports == nil {
			writeQaReportError(w, r, "availability", qaReportFailure(503, "qa_report_unavailable", "QA report service unavailable"))
			return
		}
		h.qaReports.internalScore(w, r)
	})
	mux.HandleFunc("POST /internal/pdf/apply", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" || !requireServerCallToken(w, r) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
			}
			return
		}
		h.applyPdf(w, r)
	})
	mux.HandleFunc("POST /internal/pdf/pages", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" || !requireServerCallToken(w, r) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
			}
			return
		}
		h.extractPdfPages(w, r)
	})
	mux.HandleFunc("POST /internal/plaintext/apply", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" || !requireServerCallToken(w, r) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
			}
			return
		}
		h.applyPlaintext(w, r)
	})
	mux.HandleFunc("POST /internal/pseudo-translate", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" || !requireServerCallToken(w, r) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
			}
			return
		}
		h.pseudoTranslate(w, r)
	})
	// The web server checks access and loads the file before it calls this stateless writer.
	mux.HandleFunc("POST /internal/translation-files/render", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" || !requireServerCallToken(w, r) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
			}
			return
		}
		h.renderTranslationFile(w, r)
	})
	// The read counterpart of render: the strings ingest will key the caller's copy of a file by.
	mux.HandleFunc("POST /internal/translation-files/extract", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" || !requireServerCallToken(w, r) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
			}
			return
		}
		h.extractTranslationFile(w, r)
	})
	// GitLab traffic leaves from this service's VPC NAT addresses, which are the
	// addresses published by /outbound-ip. The web app forwards GitLab REST calls
	// and self-hosted repository archives through these routes.
	mux.HandleFunc("POST /internal/gitlab/forward", func(w http.ResponseWriter, r *http.Request) {
		h.gitlabForward(w, r)
	})
	mux.HandleFunc("POST /internal/gitlab/archive", func(w http.ResponseWriter, r *http.Request) {
		h.gitlabArchive(w, r)
	})
	mux.Handle("POST /v1/editor-export/filtered/serialize", editorExport)
	// Hosted MCP exports have no browser session. The web app reads the rows as the signed-in
	// person first; this only writes them to a file.
	mux.HandleFunc("POST /internal/editor-export/filtered/serialize", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" || !requireServerCallToken(w, r) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
			}
			return
		}
		h.serializeEditorFilteredExport(w, r)
	})
	mux.HandleFunc("POST /internal/editor-export/filtered/parse", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" || !requireServerCallToken(w, r) {
			if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
				writeUnauthorized(w, "service authentication unavailable")
			}
			return
		}
		h.parseEditorFilteredExport(w, r)
	})
	for pattern, route := range map[string]http.HandlerFunc{
		"PUT /v1/storage/object":         h.putObject,
		"POST /v1/storage/read":          h.getObject,
		"POST /v1/storage/stat":          h.statObject,
		"POST /v1/storage/delete":        h.deleteObject,
		"POST /v1/storage/sign-upload":   h.signUpload,
		"POST /v1/storage/sign-download": h.signDownload,
		"POST /v1/guidelines/sync":       h.syncGuidelines,
		"POST /v1/guidelines/search":     h.searchGuidelines,
	} {
		mux.Handle(pattern, serverCallAuthMiddleware(verifier)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			route.ServeHTTP(w, r)
		})))
	}
	if h.ota != nil {
		h.ota.Register(mux)
	}
	if h.ofrep != nil {
		h.ofrep.Register(mux)
	}
}

func (h *handler) checkSpelling(ctx context.Context, locale, text, source string, accepted spellcheck.AcceptedWords) ([]SpellingIssue, error) {
	words := uniqueWords(spellcheck.WordsToCheck(text, source, accepted))
	words = dropOverlongWords(words)
	if len(words) == 0 {
		return nil, nil
	}
	return h.spellChecker.Check(ctx, locale, words)
}

// dropOverlongWords removes tokens longer than any dictionary word (encoded
// blobs, run-together strings). Hunspell suggestion time grows sharply with
// word length, and such tokens are never useful spelling warnings.
func dropOverlongWords(words []spellcheck.Word) []spellcheck.Word {
	out := make([]spellcheck.Word, 0, len(words))
	for _, word := range words {
		if utf8.RuneCountInString(word.Text) > spellcheck.MaxWordLength {
			continue
		}
		out = append(out, word)
	}
	return out
}

func (h *handler) health(w http.ResponseWriter, r *http.Request) {
	valkey := checkDependencyHealth(r.Context(), h.valkey)
	postgres := checkDependencyHealth(r.Context(), h.postgres)
	activityLog := checkDependencyHealth(r.Context(), h.activityLog)
	var glossaryInterchange healthPinger
	if h.glossaries != nil {
		glossaryInterchange = h.glossaries.interchange
	}
	glossaryInterchangeHealth := checkDependencyHealth(r.Context(), glossaryInterchange)
	var guidelineIngest healthPinger
	if h.guidelineDocuments != nil && h.guidelineDocuments.publisher != nil {
		guidelineIngest = h.guidelineDocuments.publisher
	}
	guidelineIngestHealth := checkDependencyHealth(r.Context(), guidelineIngest)

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":               "ok",
		"activity_log":         activityLog,
		"glossary_interchange": glossaryInterchangeHealth,
		"guideline_ingest":     guidelineIngestHealth,
		"valkey":               valkey,
		"postgres":             postgres,
	})
}

func checkDependencyHealth(parent context.Context, pinger healthPinger) dependencyHealth {
	if pinger == nil {
		return dependencyHealth{Status: "disabled"}
	}

	ctx, cancel := context.WithTimeout(parent, dependencyHealthTimeout)
	started := time.Now()
	err := pinger.Ping(ctx)
	roundtripMS := math.Round(float64(time.Since(started))/float64(time.Millisecond)*1000) / 1000
	cancel()

	status := "ok"
	if err != nil {
		status = "unavailable"
	}
	return dependencyHealth{Status: status, RoundtripMS: &roundtripMS}
}

func (h *handler) validateSegment(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		noteRequest(r, "code", "method_not_allowed")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if denyBrowserMutation(r) {
		writeForbidden(w, r, "Cross-origin request denied")
		return
	}

	var req validateSegmentRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxValidateSegmentBodyBytes))
	if err := decoder.Decode(&req); err != nil {
		if isRequestBodyTooLarge(err) {
			writePayloadTooLarge(w, r)
			return
		}
		writeBadRequest(w, r, "invalid JSON body")
		return
	}

	spellingRequested := requestsSpelling(req.Modes)

	var targetLocale string
	if spellingRequested {
		var err error
		targetLocale, err = validateTargetLocale(req.TargetLocale)
		if err != nil {
			writeBadRequest(w, r, err.Error())
			return
		}
	}

	checks, skippedModes, err := h.composeSegmentValidation(r.Context(), req, targetLocale, spellingRequested)
	if err != nil {
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(validateSegmentResponse{Checks: checks, SkippedModes: skippedModes})
}

func requestsSpelling(modes []string) bool {
	for _, mode := range modes {
		if strings.TrimSpace(mode) == QA_MODE_SPELLING {
			return true
		}
	}
	return false
}

func validateTargetLocale(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", errors.New("targetLocale is required when requesting spelling checks")
	}
	if _, err := language.Parse(trimmed); err != nil {
		return "", errors.New("targetLocale must be a valid BCP 47 language tag")
	}
	return trimmed, nil
}

func writeForbidden(w http.ResponseWriter, r *http.Request, message string) {
	noteRequest(r, "code", "forbidden", "reason", message)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusForbidden)
	_ = json.NewEncoder(w).Encode(map[string]string{
		"error":   "forbidden",
		"message": message,
	})
}

func writeBadRequest(w http.ResponseWriter, r *http.Request, message string) {
	noteRequest(r, "code", "bad_request", "reason", message)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusBadRequest)
	_ = json.NewEncoder(w).Encode(map[string]string{
		"error":   "bad_request",
		"message": message,
	})
}

func writePayloadTooLarge(w http.ResponseWriter, r *http.Request) {
	noteRequest(r, "code", "payload_too_large")
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusRequestEntityTooLarge)
	_ = json.NewEncoder(w).Encode(map[string]string{
		"error":   "payload_too_large",
		"message": "request body exceeds maximum allowed size",
	})
}

func isRequestBodyTooLarge(err error) bool {
	var maxBytesErr *http.MaxBytesError
	return errors.As(err, &maxBytesErr)
}
