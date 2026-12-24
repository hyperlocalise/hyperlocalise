package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/Masterminds/semver/v3"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	"github.com/hyperlocalise/hyperlocalise/internal/postgres"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	defaultPort       = "8082"
	defaultMaxDBConns = 10
)

type settings struct {
	port, databaseURL, workOSAPIKey string
	epoch, version, dogstatsdURL    string
	autumnAPIKey, autumnAPIURL      string
	allowJSON                       bool
	// localPlans gives every workspace every feature, for development.
	localPlans                      bool
	maxDBConns                      int
	maxConnections                  int // zero keeps the gateway's default
	maxSubscriptionsPerOrganization int
	connectionMetricNamespace       string
	connectionMetricName            string
	versionPolicy                   harmonia.VersionPolicy
}

func settingsFromEnv() (settings, error) {
	databaseURL, err := postgres.RuntimeURLFromEnv()
	if err != nil {
		return settings{}, fmt.Errorf("configure database: %w", err)
	}
	if databaseURL == "" {
		return settings{}, errors.New("DATABASE_URL or DATABASE_POOLER_URL is required")
	}
	s := settings{
		port:                      valueOr(os.Getenv("PORT"), defaultPort),
		databaseURL:               databaseURL,
		workOSAPIKey:              strings.TrimSpace(os.Getenv("WORKOS_API_KEY")),
		autumnAPIKey:              strings.TrimSpace(os.Getenv("AUTUMN_API_KEY")),
		autumnAPIURL:              strings.TrimSpace(os.Getenv("AUTUMN_API_URL")),
		localPlans:                strings.EqualFold(strings.TrimSpace(os.Getenv("LOCAL_AUTUMN_FEATURES_ENABLED")), "true"),
		epoch:                     valueOr(os.Getenv("HARMONIA_EPOCH"), "1"),
		version:                   valueOr(os.Getenv("DD_VERSION"), "dev"),
		dogstatsdURL:              strings.TrimSpace(os.Getenv("DD_DOGSTATSD_URL")),
		connectionMetricNamespace: strings.TrimSpace(os.Getenv("HARMONIA_CONNECTION_METRIC_NAMESPACE")),
		connectionMetricName:      valueOr(os.Getenv("HARMONIA_CONNECTION_METRIC_NAME"), "Connections"),
	}
	if port, err := strconv.Atoi(s.port); err != nil || port < 1 || port > 65535 {
		return settings{}, errors.New("PORT must be between 1 and 65535")
	}
	if raw := strings.TrimSpace(os.Getenv("HARMONIA_ALLOW_JSON")); raw != "" {
		if s.allowJSON, err = strconv.ParseBool(raw); err != nil {
			return settings{}, errors.New("HARMONIA_ALLOW_JSON must be true or false")
		}
	}
	if s.maxDBConns, err = positiveInt("HARMONIA_MAX_DB_CONNS", os.Getenv("HARMONIA_MAX_DB_CONNS"), defaultMaxDBConns); err != nil {
		return settings{}, err
	}
	if s.maxConnections, err = positiveInt("HARMONIA_MAX_CONNECTIONS", os.Getenv("HARMONIA_MAX_CONNECTIONS"), 0); err != nil {
		return settings{}, err
	}
	s.maxSubscriptionsPerOrganization, err = positiveInt("HARMONIA_MAX_SUBSCRIPTIONS_PER_ORGANIZATION",
		os.Getenv("HARMONIA_MAX_SUBSCRIPTIONS_PER_ORGANIZATION"), 0)
	if err != nil {
		return settings{}, err
	}
	s.versionPolicy, err = versionPolicyFromEnv()
	return s, err
}

// versionPolicyFromEnv reads the oldest clients to accept. A malformed minimum stops the service
// from starting, since VersionPolicy would skip it and let every client in.
func versionPolicyFromEnv() (harmonia.VersionPolicy, error) {
	policy := harmonia.VersionPolicy{
		MinimumProtocol:       harmoniav1.ProtocolVersion_PROTOCOL_VERSION_1,
		MinimumClientVersions: map[harmoniav1.ClientKind]string{},
	}
	for name, kind := range map[string]harmoniav1.ClientKind{
		"HARMONIA_MIN_IRIS_VERSION": harmoniav1.ClientKind_CLIENT_KIND_IRIS,
		"HARMONIA_MIN_WEB_VERSION":  harmoniav1.ClientKind_CLIENT_KIND_WEB,
	} {
		minimum := strings.TrimSpace(os.Getenv(name))
		if minimum == "" {
			continue
		}
		if _, err := semver.StrictNewVersion(minimum); err != nil {
			return harmonia.VersionPolicy{}, fmt.Errorf("%s must be a version such as 1.40.0", name)
		}
		policy.MinimumClientVersions[kind] = minimum
	}
	return policy, nil
}

func valueOr(value, fallback string) string {
	if value = strings.TrimSpace(value); value != "" {
		return value
	}
	return fallback
}

func positiveInt(name, raw string, fallback int) (int, error) {
	if raw = strings.TrimSpace(raw); raw == "" {
		return fallback, nil
	}
	value, err := strconv.ParseInt(raw, 10, 32)
	if err != nil || value < 1 {
		return 0, fmt.Errorf("%s must be a positive number", name)
	}
	return int(value), nil
}

// openDatabase sets the pool's size outright. pgx's own default follows the host's CPU count,
// which on Fargate is not the task's.
func openDatabase(ctx context.Context, databaseURL string, maxConns int) (*pgxpool.Pool, error) {
	config, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, err
	}
	config.MaxConns = int32(maxConns)
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}
