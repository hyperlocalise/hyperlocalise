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
	"strings"
	"syscall"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/s3compat"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/vercelblob"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
)

const (
	defaultPort       = "8081"
	readHeaderTimeout = 5 * time.Second
	readTimeout       = 10 * time.Second
	writeTimeout      = 15 * time.Second
	idleTimeout       = 60 * time.Second
	shutdownTimeout   = 10 * time.Second
	maxHeaderBytes    = 16 * 1024
	// uploadsToObjectStorageEnv turns on storing uploaded source files in object storage. Leave it
	// off until the web app that reads them through go-svc is live.
	uploadsToObjectStorageEnv = "PUBLIC_API_UPLOADS_TO_OBJECT_STORAGE"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx); err != nil {
		slog.Error("public API stopped", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		return errors.New("DATABASE_URL is required")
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
	store := &postgresStore{pool: pool, autumn: autumn}
	if store.objects, err = s3compat.RegistryFromEnv(ctx); err != nil {
		return fmt.Errorf("configure object storage: %w", err)
	}
	if store.uploadsToObjects, err = uploadsToObjectStorageFromEnv(os.Getenv(uploadsToObjectStorageEnv)); err != nil {
		return err
	}
	if store.uploadsToObjects && store.objects == nil {
		return errors.New(uploadsToObjectStorageEnv + " needs object storage (OBJECT_STORAGE_LOCATIONS)")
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
	if store.objects == nil || store.glossaryImports == nil {
		slog.Warn("glossary imports disabled", "reason", "object storage or "+glossaryInterchangeQueueURLEnv+" not configured")
	}
	blobs, err := vercelblob.FromEnv()
	if err != nil {
		return fmt.Errorf("configure Vercel Blob: %w", err)
	}
	concurrentUploads, err := concurrentUploadsFromEnv(os.Getenv(maxConcurrentUploadsEnv))
	if err != nil {
		return err
	}
	requestsPerMinute, err := requestsPerMinuteFromEnv(os.Getenv(requestsPerMinuteEnv))
	if err != nil {
		return err
	}
	options := []handlerOption{
		withReports(newPostgresReports(pool)), withAPIPool(pool), withPublicConsumers(consumerPool),
		withPlatform(newPlatformClientFromEnv()),
		withSourceIngestQueue(newSourceIngestQueueFromEnv()),
		withUploadLimit(concurrentUploads),
		withRateLimit(requestsPerMinute),
	}
	if blobs != nil {
		store.blobs = blobs
		store.sourceBlobs = blobs
	} else {
		slog.Warn("uploads and downloads of Vercel Blob files disabled", "reason", "BLOB_READ_WRITE_TOKEN not configured")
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

// uploadsToObjectStorageFromEnv reads the setting; empty means off.
func uploadsToObjectStorageFromEnv(value string) (bool, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return false, nil
	}
	enabled, err := strconv.ParseBool(value)
	if err != nil {
		return false, errors.New(uploadsToObjectStorageEnv + " must be true or false")
	}
	return enabled, nil
}
