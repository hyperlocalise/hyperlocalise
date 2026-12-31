package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
	// Date filters count days in the reader's time zone, which needs the zone database even
	// where the image has none.
	_ "time/tzdata"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/hyperlocalise/hyperlocalise/internal/dataforseo"
	"github.com/hyperlocalise/hyperlocalise/internal/dbtrace"
	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/hyperlocalise/hyperlocalise/internal/experiment"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines/check"
	guidelinepg "github.com/hyperlocalise/hyperlocalise/internal/guidelines/postgres"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/vercelblob"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/ota"
	"github.com/hyperlocalise/hyperlocalise/internal/postgres"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsconnect"
	"github.com/hyperlocalise/hyperlocalise/internal/workosflags"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/workos/workos-go/v11"
)

const (
	serverReadHeaderTimeout = 5 * time.Second
	serverReadTimeout       = 75 * time.Second
	serverWriteTimeout      = 75 * time.Second
	// serverIdleTimeout is longer than the load balancer keeps an unused connection. Otherwise a
	// request it sends just as this closes the connection is answered with a 502.
	serverIdleTimeout     = 180 * time.Second
	serverShutdownTimeout = 10 * time.Second
	// telemetryShutdownReserve reserves part of the shutdown budget for flushing spans.
	telemetryShutdownReserve = 2 * time.Second
	// backgroundInterruptReserve is how long before the end of the shutdown budget background work
	// is interrupted.
	backgroundInterruptReserve = 2 * time.Second

	defaultHunspellDictDir = "/usr/share/hunspell"
)

// backgroundWork is the work that goes on after its request answered. Shutdown waits for it.
var backgroundWork = background.NewGroup()

func newHTTPServer(addr string, handler http.Handler) *http.Server {
	return &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: serverReadHeaderTimeout,
		ReadTimeout:       serverReadTimeout,
		WriteTimeout:      serverWriteTimeout,
		IdleTimeout:       serverIdleTimeout,
		// TLS, header and connection errors from net/http are warnings, as in public-api.
		ErrorLog: slog.NewLogLogger(slog.Default().Handler(), slog.LevelWarn),
	}
}

// fatal logs a startup or serve error and stops the service. log.Fatalf would log it as INFO.
func fatal(step string, err error) {
	slog.Error(step+" failed", "error", err)
	os.Exit(1)
}

func main() {
	// The Lambda that runs Iris generation jobs is this same program: iris-generation-lambda.go.
	if os.Getenv("AWS_LAMBDA_RUNTIME_API") != "" {
		runIrisGenerationLambda()
		return
	}

	servicelog.Setup(otelServiceName)

	shutdownTelemetry, err := initTelemetry(context.Background())
	if err != nil {
		slog.Warn("configure telemetry failed; continuing without tracing", "error", err)
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	verifier, err := NewWorkOSSessionVerifier(os.Getenv("WORKOS_COOKIE_PASSWORD"))
	if err != nil {
		fatal("configure WorkOS auth", err)
	}

	dictDir := os.Getenv("HUNSPELL_DICT_DIR")
	if dictDir == "" {
		dictDir = defaultHunspellDictDir
	}

	spellChecker, closeSpellChecker, err := newSpellChecker(dictDir)
	if err != nil {
		slog.Warn("configure spell checker failed; continuing without spell check", "error", err)
		spellChecker = NoopSpellChecker{}
		closeSpellChecker = func() error { return nil }
	}

	defer func() {
		if err := closeSpellChecker(); err != nil {
			slog.Warn("close spell checker failed", "error", err)
		}
	}()

	h := newHandler()
	activityLogQueue, activityLogErr := newActivityLogQueue(context.Background())
	if activityLogErr != nil {
		slog.Warn("configure activity log queue failed", "error", activityLogErr)
	}
	if activityLogQueue != nil {
		h.activityLog = activityLogQueue
	}
	activityLogPublisher := &databaseActivityLog{queue: activityLogQueue}
	interchangePublisher, interchangeErr := newGlossaryInterchangePublisher(context.Background())
	if interchangeErr != nil {
		slog.Warn("configure glossary interchange publisher failed", "error", interchangeErr)
	}
	memoryInterchangePublisher, memoryInterchangeErr := newMemoryInterchangePublisher(context.Background())
	if memoryInterchangeErr != nil {
		slog.Warn("configure memory interchange publisher failed", "error", memoryInterchangeErr)
	}
	operationsQueue, operationsQueueErr := operations.PublisherFromEnv(context.Background())
	if operationsQueueErr != nil {
		slog.Warn("configure operations publisher failed", "error", operationsQueueErr)
	} else if operationsQueue == nil {
		slog.Warn("operations_publisher_disabled", "reason", "missing_queue_url", "environment_variable", operations.QueueURLEnv)
	}
	h.spellChecker = spellChecker
	h.dictionaries = &dictionaryAPI{activityLog: activityLogPublisher}
	tms := tmsconnect.New(os.Getenv("WORKOS_COOKIE_PASSWORD"))
	h.glossaries = &glossaryAPI{activityLog: activityLogPublisher, interchange: interchangePublisher, operations: operationsQueue, tms: tms}
	h.memories = &memoryAPI{
		activityLog: activityLogPublisher,
		interchange: memoryInterchangePublisher,
		operations:  operationsQueue,
		analytics:   newGAProductUsageTrackerFromEnv(),
		tms:         tms,
	}
	h.qaReports = &qaReportAPI{activityLog: activityLogPublisher}
	h.teams = &teamAPI{activityLog: activityLogPublisher}
	h.members = &memberAPI{
		seats:     fallbackMemberSeats{limit: localSeatFallbackLimit},
		analytics: newGAProductUsageTrackerFromEnv(),
	}
	h.workspaceSettings = &workspaceSettingsAPI{activityLog: activityLogPublisher}
	h.sampleWorkspace = &sampleWorkspaceAPI{}
	h.sessionOrganizations = &sessionOrganizationsAPI{}
	h.sessionAccount = &sessionAccountAPI{}
	h.sessionOnboarding = &sessionOnboardingAPI{analytics: newGAProductUsageTrackerFromEnv()}
	h.irisGeneration = newIrisGenerationAPI(irisProviderKeysFromEnv())
	irisQueue, irisQueueErr := newIrisGenerationQueue(context.Background())
	if irisQueueErr != nil {
		slog.Warn("configure Iris generation queue failed; jobs run in this process", "error", irisQueueErr)
	} else if irisQueue == nil {
		slog.Warn("iris_generation_queue_disabled", "reason", "missing_queue_url", "environment_variable", irisGenerationQueueURLEnv)
	} else {
		h.irisGeneration.queue = irisQueue
	}
	h.apiKeys = &apiKeyAPI{activityLog: activityLogPublisher}
	h.connectedAgents = &connectedAgentAPI{}
	h.userSessions = &userSessionAPI{}
	h.settings = &settingsAPI{activityLog: activityLogPublisher, webhookSecrets: newWebhookSecretMinterFromEnv()}
	h.issueSheets = &issueSheetAPI{activityLog: activityLogPublisher}
	h.notifications = &notificationsAPI{}
	h.activityLogs = &activityLogAPI{operations: operationsQueue}
	h.billing = &billingAPI{}
	visualContextMatchPublisher, visualContextMatchErr := newVisualContextMatchPublisher(context.Background())
	if visualContextMatchErr != nil {
		slog.Warn("configure visual context match publisher failed", "error", visualContextMatchErr)
	}
	evalQueue, evalQueueErr := evals.PublisherFromEnv(context.Background())
	if evalQueueErr != nil {
		slog.Warn("configure eval publisher failed", "error", evalQueueErr)
	} else if evalQueue == nil {
		slog.Warn("eval_publisher_disabled", "reason", "missing_queue_url", "environment_variable", evals.QueueURLEnv)
	}
	h.evalQueue = evalQueue
	h.contentEditor = &editorCatAPI{matchPublisher: visualContextMatchPublisher, spellChecker: spellChecker, queries: h.issueSheets}
	h.projects = &projectAPI{activityLog: activityLogPublisher, tms: tms, operations: operationsQueue}
	h.conversations = &conversationAPI{}
	h.automations = &automationAPI{activityLog: activityLogPublisher}
	h.overview = &overviewAPI{}
	h.issueSheets.checkAIAllowed = func(ctx context.Context, organizationID, projectID string) error {
		return h.projects.ensureJobAIAllowed(ctx, organizationID, projectID, "", nil)
	}
	publicAuth := newPublicAPIAuthFromEnv(nil, nil)
	h.publicJobs = &publicJobsAPI{auth: publicAuth}
	h.publicJobWrites = &publicJobWritesAPI{auth: publicAuth, projects: h.projects}
	h.publicFiles = &publicFilesAPI{auth: publicAuth, projects: h.projects}
	h.publicMemory = &publicMemoryAPI{auth: publicAuth, memories: h.memories}
	if autumnKey := strings.TrimSpace(os.Getenv("AUTUMN_API_KEY")); autumnKey != "" {
		if client, err := autumn.NewClient(autumn.Config{SecretKey: autumnKey, BaseURL: os.Getenv("AUTUMN_API_URL")}); err != nil {
			slog.Warn("configure autumn failed", "error", err)
		} else {
			h.autumn = client
			h.issueSheets.autumn = autumnClientChecker{client: client}
			h.overview.autumn = autumnClientChecker{client: client}
			h.members.seats = autumnMemberSeats{client: client}
			h.projects.autumn = client
			h.billing.autumn = client
			h.settings.autumn = client
			history := newActivityLogHistory(client)
			h.activityLogs.history = history
			h.activityLogs.exportAllowed = activityLogExportAllowed(client)
			h.contentEditor.history = history
			h.qaReports.history = history
		}
	}
	var membershipLookup organizationMembershipLookup
	var workosClient *workos.Client
	if key := strings.TrimSpace(os.Getenv("WORKOS_API_KEY")); key != "" {
		workosClient = workos.NewClient(key, workos.WithBaseURL(publicauth.WorkOSAPIBaseURL()))
		membershipLookup = publicauth.NewWorkOSMembershipLookup(key)
		h.settings.signIn = workosSignIn{client: workosClient}
		h.members.workos = newLiveMemberWorkos(key, publicauth.WorkOSAPIBaseURL())
		h.teams.workosSynced = h.members.workos != nil
		if identity := newLiveMemberWorkos(key, publicauth.WorkOSAPIBaseURL()); identity != nil {
			h.sessionOnboarding.workos = identity
		}
		if identity := newLiveMemberWorkos(key, publicauth.WorkOSAPIBaseURL()); identity != nil {
			h.workspaceSettings.workos = identity
		}
		if sessions := newLiveMemberWorkos(key, publicauth.WorkOSAPIBaseURL()); sessions != nil {
			h.userSessions.workos = sessions
		}
	}
	h.workspace = &workspaceAPI{membership: membershipLookup, activityLog: activityLogPublisher}
	if h.irisGeneration != nil {
		h.irisGeneration.membership = membershipLookup
	}
	h.knowledgeMemories = &knowledgeMemoryAPI{workspace: h.workspace}
	if h.autumn != nil {
		h.knowledgeMemories.autumn = autumnClientChecker{client: h.autumn}
		h.contentEditor.autumn = autumnClientChecker{client: h.autumn}
	}
	h.reports = newReportingAPI()
	h.localisationAudits = newLocalisationAuditReadsAPI()
	h.pipes = &pipesAPI{activityLog: activityLogPublisher, autumn: h.autumn, analytics: newGAProductUsageTrackerFromEnv()}
	h.gitlabEgress = &gitlabEgressAPI{}
	logGitLabGitAvailability()
	h.workspaceIntegrations = &workspaceIntegrationsAPI{}
	if workosClient != nil {
		h.workspace.flags = workosflags.Checker{Client: workosClient}
		h.issueSheets.flags = h.workspace.flags
		h.apiKeys.flags = h.workspace.flags
		h.workspace.pipes = workosPipeTokens{client: workosClient}
		h.pipes.accounts = livePipesAccounts{client: workosClient}
	}

	if apiKey := strings.TrimSpace(os.Getenv("DATAFORSEO_API_KEY")); apiKey != "" {
		client, err := dataforseo.NewClient(dataforseo.Config{APIKey: apiKey})
		if err != nil {
			slog.Warn("configure dataforseo failed", "error", err)
		} else {
			h.research = newDataForSEOResearch(client)
		}
	}

	var guidelinePool, servicePool *pgxpool.Pool
	databaseURL, err := postgres.RuntimeURLFromEnv()
	if err != nil {
		fatal("configure database", err)
	}
	if databaseURL != "" {
		pool, err := openServiceDatabase(context.Background(), databaseURL, os.Getenv(goSvcMaxDBConnsEnv))
		if err != nil {
			fatal("configure dictionary store", err)
		}
		defer pool.Close()
		h.postgres = pool
		guidelinePool = pool
		servicePool = pool
		traced := dbtrace.Wrap(pool)
		activityLogPublisher.db = traced
		h.dictionaries.pool = traced
		h.glossaries.pool = traced
		h.memories.pool = traced
		h.qaReports.pool = traced
		h.issueSheets.pool = traced
		h.notifications.pool = traced
		h.teams.pool = traced
		h.members.pool = traced
		h.workspaceSettings.pool = traced
		h.sampleWorkspace.pool = traced
		h.sessionOrganizations.pool = traced
		h.sessionAccount.pool = traced
		h.sessionOnboarding.pool = traced
		if h.irisGeneration != nil {
			h.irisGeneration.pool = traced
		}
		h.apiKeys.pool = traced
		h.connectedAgents.pool = traced
		h.userSessions.pool = traced
		h.settings.pool = traced
		h.activityLogs.pool = traced
		h.billing.pool = traced
		h.contentEditor.Pool = traced
		h.projects.pool = traced
		h.conversations.pool = traced
		h.automations.pool = traced
		h.overview.pool = traced
		h.reports.Pool = traced
		h.localisationAudits.pool = traced
		publicAuth.pool = traced
		h.workspace.pool = traced
		h.pipes.pool = traced
		h.gitlabEgress.pool = traced
		h.workspaceIntegrations.pool = traced
		store := experiment.NewPGStoreFromPool(traced)
		h.ofrep = experiment.NewOFREPHandler(store)
		h.ota = ota.NewHandler(ota.NewPGLookup(traced))
	}

	storageCtx, cancelStorage := context.WithTimeout(context.Background(), 15*time.Second)
	s3Objects, err := configureObjectStorage(storageCtx)
	cancelStorage()
	if err != nil {
		fatal("configure object storage", err)
	}
	blobs, err := vercelblob.FromEnv()
	if err != nil {
		fatal("configure Vercel Blob", err)
	}
	if blobs == nil {
		slog.Warn("vercel blob storage disabled", "reason", "BLOB_READ_WRITE_TOKEN not configured")
	}
	// files is for the stored files that used to live in Vercel Blob: it reads both providers and
	// writes to the chosen one. Every other module uses h.objects, object storage only. See
	// docs/adr/2026-12-14-stored-file-providers-design.md.
	files, err := vercelblob.RegistryFromEnv(s3Objects, blobs)
	if err != nil {
		fatal("configure stored files", err)
	}
	h.objects = files.ObjectStorage()
	h.glossaries.objects = h.objects
	h.memories.objects = h.objects
	h.activityLogs.objects = h.objects
	h.contentEditor.objects = files
	h.projects.objects = h.objects
	h.storedFiles = &storedFileService{objects: files}
	if h.contentEditor.Pool != nil {
		h.storedFiles.pool = h.contentEditor.Pool
	}
	h.contentEditor.ai = h.irisGeneration
	h.projects.storedFiles = h.storedFiles
	h.automations.storedFiles = h.storedFiles
	h.automations.knowledgeText = newAutomationKnowledgeExtractor()
	h.sampleWorkspace.objects = h.objects
	if h.irisGeneration != nil {
		h.irisGeneration.objects = h.objects
	}
	guidelineIngestPublisher, guidelineIngestErr := newGuidelineIngestPublisher(context.Background())
	if guidelineIngestErr != nil {
		slog.Warn("configure guideline ingest publisher failed", "error", guidelineIngestErr)
	}
	if guidelineIngestPublisher != nil {
		h.knowledgeMemories.guidelineIngest = guidelineIngestPublisher
	}
	h.guidelineDocuments = newGuidelineDocumentAPI(h.knowledgeMemories, h.objects, guidelineIngestPublisher)
	h.guidelineDocuments.pipes = h.pipes

	guidelineSearch, closeGuidelines, err := configureGuidelineSearch(guidelinePool)
	if err != nil {
		fatal("configure guideline search", err)
	}
	defer closeGuidelines()
	h.guidelines = guidelineSearch
	h.guidelineCheck = &guidelineCheckAPI{knowledge: h.knowledgeMemories}
	if workosClient != nil && servicePool != nil {
		flag := newWorkosUsageBillingFlag(dbtrace.Wrap(servicePool), workosClient)
		h.billing.usageBilling = flag
		h.guidelineCheck.usageBilling = flag
		h.guidelineDocuments.usageBilling = flag
		if h.irisGeneration != nil {
			h.irisGeneration.usageBilling = flag
		}
	}
	if h.autumn != nil {
		h.guidelineCheck.meter = h.autumn
		if h.irisGeneration != nil {
			h.irisGeneration.meter = h.autumn
		}
	}
	checkClassifier, err := newGuidelineCheckClassifier()
	if err != nil {
		fatal("configure guideline check classifier", err)
	}
	checkModel, err := newGuidelineCheckModel()
	if err != nil {
		fatal("configure guideline check model", err)
	}
	// Without a search index, checks still apply mandatory guidelines.
	checkRetriever := guidelineSearch
	if checkRetriever == nil && guidelinePool != nil {
		checkRetriever = guidelines.NewService(guidelinepg.NewWithPool(guidelinePool), nil)
	}
	if checkRetriever != nil && guidelinePool != nil {
		h.guidelineRetrieve = &guidelineRetrieveAPI{retriever: checkRetriever, pool: guidelinePool}
	}

	valkeyClient, err := configureValkey()
	if err != nil {
		fatal("configure valkey", err)
	}
	if valkeyClient != nil {
		h.valkey = valkeyClient
		h.overviewCache = valkeyClient
		h.researchCache = valkeyClient
		h.dictionaries.wordsCache = valkeyClient
		h.glossaries.readCache = valkeyClient
		h.localisationAudits.cache = valkeyClient
		defer valkeyClient.Close()
	}
	if checkClassifier != nil && checkRetriever != nil {
		var checkOpts []check.Option
		if valkeyClient != nil {
			checkOpts = append(checkOpts, check.WithCache(valkeyClient))
		}
		h.guidelineCheck.checker = check.New(checkRetriever, checkClassifier, checkModel, checkOpts...)
	}
	h.qaReports.guidelines = h.guidelineCheck
	membershipLookup = publicauth.NewCachedMembershipLookup(membershipLookup, membershipCacheStore(valkeyClient))
	h.dictionaries.membership = membershipLookup
	h.glossaries.membership = membershipLookup
	h.memories.membership = membershipLookup
	h.qaReports.membership = membershipLookup
	h.teams.membership = membershipLookup
	h.members.membership = membershipLookup
	h.workspaceSettings.membership = membershipLookup
	h.sampleWorkspace.membership = membershipLookup
	h.apiKeys.membership = membershipLookup
	h.connectedAgents.membership = membershipLookup
	h.settings.membership = membershipLookup
	h.issueSheets.membership = membershipLookup
	h.notifications.membership = membershipLookup
	h.activityLogs.membership = membershipLookup
	h.billing.membership = membershipLookup
	h.contentEditor.membership = membershipLookup
	h.projects.membership = membershipLookup
	h.conversations.membership = membershipLookup
	h.automations.membership = membershipLookup
	h.overview.membership = membershipLookup
	h.reports.membership = membershipLookup
	publicAuth.membership = membershipLookup
	h.workspace.membership = membershipLookup
	h.pipes.membership = membershipLookup
	h.gitlabEgress.membership = membershipLookup
	h.workspaceIntegrations.membership = membershipLookup

	meterClient, err := newMeterClientFromEnv()
	if err != nil {
		fatal("configure billing service", err)
	}
	// Assigned only when set: a nil *meter.Client in the interface would not equal nil.
	if meterClient != nil {
		h.meter = meterClient
	}

	mux := http.NewServeMux()
	registerRoutes(mux, h, verifier)
	var routes http.Handler = mux
	if valkeyClient != nil {
		routes = syncWakeMiddleware(valkeyClient, mux)
	}

	// Loops that must take on nothing new once a shutdown begins.
	loopCtx, stopLoops := context.WithCancel(context.Background())
	defer stopLoops()
	// With a queue, the schedule of the Lambda looks after the jobs.
	if h.irisGeneration != nil && h.objects != nil && h.irisGeneration.queue == nil {
		go h.irisGeneration.RunRecovery(loopCtx)
	}
	waitForOutbox := func(context.Context) {}
	if meterClient != nil && servicePool != nil {
		waitForOutbox = startUsageOutbox(loopCtx, dbtrace.Wrap(servicePool), meterClient)
	}

	addr := ":" + port
	// Keep request logging inside tracing. requestLogMiddleware copies the mux
	// Pattern back onto the outer request so spans keep the matched route.
	server := newHTTPServer(addr, tracingMiddleware(compressionMiddleware(requestLogMiddleware(corsMiddleware(routes)))))

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	serveErrCh := make(chan error, 1)
	go func() {
		slog.Info("go-svc listening", "addr", addr)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			serveErrCh <- err
			return
		}
		serveErrCh <- nil
	}()

	select {
	case err := <-serveErrCh:
		if err != nil {
			fatal("serve", err)
		}
	case <-ctx.Done():
		slog.Info("received shutdown signal: no longer accepting new requests")
		stopLoops()

		shutdownCtx, cancel := context.WithTimeout(context.Background(), serverShutdownTimeout)
		defer cancel()

		serverBudget := serverShutdownTimeout
		if shutdownTelemetry != nil {
			serverBudget -= telemetryShutdownReserve
		}
		serverShutdownCtx, serverCancel := context.WithTimeout(shutdownCtx, serverBudget)
		defer serverCancel()
		// Work that would not finish in time is told so, while it can still record that.
		interrupt := time.AfterFunc(serverBudget-backgroundInterruptReserve, backgroundWork.Interrupt)
		defer interrupt.Stop()
		if err := server.Shutdown(serverShutdownCtx); err != nil {
			slog.Warn("graceful shutdown failed", "error", err)
		}
		if err := <-serveErrCh; err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Warn("serve after shutdown failed", "error", err)
		}
		memorySuggestions.Stop()
		// TMS imports and Master TM promotions, among others, run after their request.
		if !backgroundWork.Wait(serverShutdownCtx) {
			slog.Warn("background_work_shutdown_timeout")
		}
		waitForOutbox(serverShutdownCtx)

		if shutdownTelemetry != nil {
			// Use the overall shutdown context so telemetry gets the reserved flush window.
			if err := shutdownTelemetry(shutdownCtx); err != nil {
				slog.Warn("shutdown telemetry failed", "error", err)
			}
		}
	}
}
