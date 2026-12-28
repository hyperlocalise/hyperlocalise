// Command harmonia serves Harmonia, the content editor's sync service, at
// harmonia.hyperlocalise.com. The gateway is internal/harmoniagateway, the feed of changes
// internal/harmoniafeed and the editor's rules internal/harmoniaservice; this package starts them,
// and stops them without losing a client's edit.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/dbtrace"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/valkey"
)

const (
	serviceName = "harmonia"
	routePrefix = "/v1/harmonia"

	readHeaderTimeout = 5 * time.Second
	// An HTTP pull waits up to 25 s for a change. WebSockets clear both deadlines.
	readTimeout    = 60 * time.Second
	writeTimeout   = 60 * time.Second
	idleTimeout    = 180 * time.Second // longer than the load balancer keeps an unused connection
	maxHeaderBytes = 16 * 1024

	valkeyRetryInterval = 15 * time.Second

	// ECS sends SIGKILL 60 s after SIGTERM. These add up to 45 s.
	drainSpread           = 20 * time.Second
	drainTimeout          = 37 * time.Second
	serverShutdownTimeout = 5 * time.Second
	metricsFlushTimeout   = 3 * time.Second
)

func main() {
	servicelog.Setup(serviceName)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx); err != nil {
		slog.Error("harmonia stopped", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	settings, err := settingsFromEnv()
	if err != nil {
		return err
	}
	pool, err := openDatabase(ctx, settings.databaseURL, settings.maxDBConns)
	if err != nil {
		return fmt.Errorf("open database: %w", err)
	}
	defer pool.Close()
	metrics, err := newMetrics(settings.dogstatsdURL)
	if err != nil {
		return fmt.Errorf("configure metrics: %w", err)
	}
	defer metrics.close(metricsFlushTimeout)

	// Valkey only makes changes arrive sooner and shows who else is in a file, so the service
	// starts and runs without it.
	var cache publicauth.CacheStore
	var presence harmoniagateway.Presence
	var valkeyClient *valkey.Client
	if config := valkey.ConfigFromEnv(); config.Enabled() {
		config.ClientName = serviceName
		if valkeyClient, err = valkey.NewReconnecting(config, valkeyRetryInterval, slog.Default()); err != nil {
			return fmt.Errorf("configure valkey: %w", err)
		}
		defer valkeyClient.Close()
		cache = valkeyClient
		presence = harmoniafeed.NewPresence(valkeyClient, 0, nil)
	} else {
		slog.Warn("harmonia presence disabled", "reason", "VALKEY_ENDPOINT not configured")
	}

	membership := publicauth.NewWorkOSMembershipLookup(settings.workOSAPIKey)
	if membership == nil {
		slog.Warn("harmonia denies every file", "reason", "WORKOS_API_KEY not configured")
	}
	membership = publicauth.NewCachedMembershipLookup(membership, cache)

	feed := harmoniafeed.New(harmoniafeed.Config{Pool: pool, Valkey: valkeyClient, Metrics: metrics})
	database := dbtrace.Wrap(pool)
	authorizer := harmoniaservice.Authorizer{Pool: database, Membership: membership}
	statuses := harmoniaservice.NewStatusWatcher(pool)
	lists := harmoniaservice.NewListWatcher(pool)
	queriesAllowed, err := queriesPlanCheck(settings)
	if err != nil {
		return fmt.Errorf("configure billing: %w", err)
	}
	gateway, err := harmoniagateway.New(harmoniagateway.Config{
		Authenticator:                   harmoniaservice.Authenticator{Verifier: publicauth.NewAccessTokenVerifierFromEnv(), DB: database},
		Authorizer:                      authorizer,
		Store:                           harmoniaservice.Store{Pool: database},
		Scopes:                          harmoniaservice.Scopes(authorizer, statuses, lists, queriesAllowed),
		Mutator:                         harmoniaservice.Mutator{Pool: database, Membership: membership, Notify: feed.Notify, QueriesAllowed: queriesAllowed},
		Feed:                            harmoniagateway.FromFeed(feed),
		Presence:                        presence,
		People:                          harmoniaservice.People{DB: database},
		Epoch:                           settings.epoch,
		ServerVersion:                   settings.version,
		AllowJSON:                       settings.allowJSON,
		VersionPolicy:                   harmonia.CurrentVersionPolicy(),
		MaxSnapshots:                    max(1, settings.maxDBConns/2),
		MaxConnections:                  settings.maxConnections,
		MaxSubscriptionsPerOrganization: settings.maxSubscriptionsPerOrganization,
		Metrics:                         metrics,
		StartSpan:                       startSpan,
	})
	if err != nil {
		return err
	}

	// The feed outlives the signal: draining connections still follow it.
	background, stopBackground := context.WithCancel(context.Background())
	defer stopBackground()
	feedStopped := make(chan struct{})
	go func() {
		defer close(feedStopped)
		_ = feed.Run(background)
	}()
	go statuses.Run(background)
	go lists.Run(background)
	go metrics.reportLoad(background, gateway, feed)
	if settings.connectionMetricNamespace != "" {
		publisher, err := newConnectionPublisher(ctx, settings.connectionMetricNamespace, settings.connectionMetricName)
		if err != nil {
			return fmt.Errorf("configure CloudWatch: %w", err)
		}
		go publisher.run(background, func() int { return gateway.Stats().Connections })
	} else {
		slog.Info("harmonia scaling metric disabled", "reason", "HARMONIA_CONNECTION_METRIC_NAMESPACE not configured")
	}

	health := &healthCheck{loopAge: feed.LoopAge}
	server := &http.Server{
		Addr:              ":" + settings.port,
		Handler:           newHandler(gateway, health),
		ReadHeaderTimeout: readHeaderTimeout,
		ReadTimeout:       readTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       idleTimeout,
		MaxHeaderBytes:    maxHeaderBytes,
		ErrorLog:          slog.NewLogLogger(slog.Default().Handler(), slog.LevelWarn),
	}
	finished := make(chan error, 1)
	go func() { finished <- server.ListenAndServe() }()
	slog.Info("harmonia listening", "port", settings.port, "epoch", settings.epoch,
		"max_db_conns", pool.Config().MaxConns, "valkey", valkeyClient != nil)

	select {
	case err := <-finished:
		return fmt.Errorf("serve harmonia: %w", err)
	case <-ctx.Done():
	}
	health.draining.Store(true)
	drainCtx, cancelDrain := context.WithTimeout(context.Background(), drainTimeout)
	defer cancelDrain()
	gateway.Drain(drainCtx, drainSpread)
	shutdownCtx, cancelShutdown := context.WithTimeout(context.Background(), serverShutdownTimeout)
	defer cancelShutdown()
	shutdownErr := server.Shutdown(shutdownCtx)
	if shutdownErr != nil {
		shutdownErr = errors.Join(fmt.Errorf("shut down harmonia: %w", shutdownErr), server.Close())
	}
	stopBackground()
	<-feedStopped
	return shutdownErr
}
