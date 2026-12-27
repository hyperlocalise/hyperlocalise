package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/s3compat"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/vercelblob"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/postgres"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/workosflags"
	"github.com/workos/workos-go/v11"
)

const (
	defaultPort       = "8081"
	readHeaderTimeout = 5 * time.Second
	readTimeout       = 10 * time.Second
	writeTimeout      = 15 * time.Second
	// idleTimeout is longer than the load balancer keeps an unused connection. Otherwise a request it
	// sends just as this closes the connection is answered with a 502.
	idleTimeout     = 180 * time.Second
	shutdownTimeout = 10 * time.Second
	maxHeaderBytes  = 16 * 1024
)

func main() {
	servicelog.Setup(serviceName)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx); err != nil {
		slog.Error("public API stopped", "error", err)
		os.Exit(1)
	}
}

// newFlagChecker reads WorkOS feature flags. Without a key every flag is off.
func newFlagChecker(workosAPIKey string) workosflags.Checker {
	if workosAPIKey == "" {
		return workosflags.Checker{}
	}
	return workosflags.Checker{Client: workos.NewClient(workosAPIKey, workos.WithBaseURL(publicauth.WorkOSAPIBaseURL()))}
}

func run(ctx context.Context) error {
	databaseURL, err := postgres.RuntimeURLFromEnv()
	if err != nil {
		return fmt.Errorf("configure database: %w", err)
	}
	if databaseURL == "" {
		return errors.New("DATABASE_URL or DATABASE_POOLER_URL is required")
	}
	pool, err := openServiceDatabase(ctx, databaseURL)
	if err != nil {
		return fmt.Errorf("open database: %w", err)
	}
	defer pool.Close()
	if err := pool.Ping(ctx); err != nil {
		return fmt.Errorf("connect database: %w", err)
	}
	// OTA and OFREP are public app traffic; their own small pool keeps a spike there from
	// starving the authenticated API, and the other way round.
	consumerPool, err := openPublicConsumerDatabase(ctx, databaseURL, os.Getenv(publicConsumerMaxDBConnsEnv))
	if err != nil {
		return fmt.Errorf("open public consumer database: %w", err)
	}
	defer consumerPool.Close()
	autumn := autumnClientFromEnv(os.Getenv("AUTUMN_API_KEY"))
	membership := publicauth.NewWorkOSMembershipLookup(os.Getenv("WORKOS_API_KEY"))
	if membership == nil {
		slog.Warn("token authentication disabled", "reason", "WORKOS_API_KEY not configured")
	}
	auth := newPostgresAuthenticator(pool, publicauth.NewCachedMembershipLookup(membership, nil), autumn)
	port := os.Getenv("PORT")
	if port == "" {
		port = defaultPort
	}
	number, err := strconv.Atoi(port)
	if err != nil || number < 1 || number > 65535 {
		return errors.New("PORT must be between 1 and 65535")
	}
	store := &postgresStore{pool: pool, reads: newSharedReads(), autumn: autumn}
	s3Objects, err := s3compat.RegistryFromEnv(ctx)
	if err != nil {
		return fmt.Errorf("configure object storage: %w", err)
	}
	blobs, err := vercelblob.FromEnv()
	if err != nil {
		return fmt.Errorf("configure Vercel Blob: %w", err)
	}
	if blobs == nil {
		slog.Warn("vercel blob storage disabled", "reason", "BLOB_READ_WRITE_TOKEN not configured")
	}
	if store.objects, err = vercelblob.RegistryFromEnv(s3Objects, blobs); err != nil {
		return fmt.Errorf("configure stored files: %w", err)
	}
	if store.glossaryImports, err = newGlossaryImportQueue(ctx); err != nil {
		return fmt.Errorf("configure glossary import queue: %w", err)
	}
	if store.matches, err = newScreenshotMatchQueue(ctx); err != nil {
		return fmt.Errorf("configure screenshot match queue: %w", err)
	}
	if store.matches == nil {
		slog.Warn("screenshot matching disabled", "reason", visualContextMatchQueueURLEnv+" not configured")
	}
	if store.objects.ObjectStorage() == nil || store.glossaryImports == nil {
		slog.Warn("glossary imports disabled", "reason", "object storage or "+glossaryInterchangeQueueURLEnv+" not configured")
	}
	concurrentUploads, err := concurrentUploadsFromEnv(os.Getenv(maxConcurrentUploadsEnv))
	if err != nil {
		return err
	}
	requestsPerMinute, err := requestsPerMinuteFromEnv(os.Getenv(requestsPerMinuteEnv))
	if err != nil {
		return err
	}
	if store.operations, err = operations.PublisherFromEnv(ctx); err != nil {
		return fmt.Errorf("configure operations queue: %w", err)
	}
	if store.operations == nil {
		slog.Warn("operations disabled", "reason", operations.QueueURLEnv+" not configured")
	}
	evalQueue, err := evals.PublisherFromEnv(ctx)
	if err != nil {
		return fmt.Errorf("configure eval queue: %w", err)
	}
	if evalQueue == nil {
		slog.Warn("starting evals disabled", "reason", evals.QueueURLEnv+" not configured")
	}
	options := []handlerOption{
		withReports(newPostgresReports(pool)), withAPIPool(pool), withPublicConsumers(consumerPool),
		withPlatform(newPlatformClientFromEnv()),
		withSourceIngestQueue(newSourceIngestQueueFromEnv()),
		withUploadLimit(concurrentUploads),
		withRateLimit(requestsPerMinute),
		withEvals(pool, evalQueue, newFlagChecker(os.Getenv("WORKOS_API_KEY"))),
	}
	store.webhookSecrets = newWebhookSecretMinterFromEnv()
	server := &http.Server{
		Addr:              ":" + port,
		Handler:           newHandlerWithOutbound(auth, store, nil, options...),
		ReadHeaderTimeout: readHeaderTimeout,
		ReadTimeout:       readTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       idleTimeout,
		MaxHeaderBytes:    maxHeaderBytes,
		// TLS, header and connection errors from net/http go to the JSON log too.
		ErrorLog: slog.NewLogLogger(slog.Default().Handler(), slog.LevelWarn),
	}
	finished := make(chan error, 1)
	go func() { finished <- server.ListenAndServe() }()
	slog.Info("public API listening", "port", port)
	select {
	case err := <-finished:
		return fmt.Errorf("serve public API: %w", err)
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			if closeErr := server.Close(); closeErr != nil {
				return errors.Join(err, closeErr)
			}
			return fmt.Errorf("shutdown public API: %w", err)
		}
		if err := <-finished; !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	}
}
