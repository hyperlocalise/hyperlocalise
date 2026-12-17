package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/jackc/pgx/v5/pgxpool"
)

type activityLogHandler struct {
	logger   *slog.Logger
	store    *activitylog.Store
	database *databaseConnection
}

type databaseConnection struct {
	mu       sync.Mutex
	provider interface {
		Load(context.Context) (string, error)
	}
	logger      *slog.Logger
	store       *activitylog.Store
	pool        *pgxpool.Pool
	databaseURL string
}

type batchItemFailure struct {
	ItemIdentifier string `json:"itemIdentifier"`
}

type batchResponse struct {
	BatchItemFailures []batchItemFailure `json:"batchItemFailures"`
}

const (
	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 10 * time.Second
	databaseWriteTimeout          = 5 * time.Second
)

func (h *activityLogHandler) Handle(ctx context.Context, event events.SQSEvent) (batchResponse, error) {
	store, err := h.currentStore(ctx)
	if err != nil {
		lambdalog.BatchFailed(ctx, h.logger, "activity_log_database_configuration_failed", "connect_database", err, len(event.Records))
		return batchResponse{}, err
	}

	failed := make([]batchItemFailure, 0)
	for _, record := range event.Records {
		retry := lambdalog.Message(ctx, h.logger, record, func(ctx context.Context) lambdalog.Result {
			return persistRecord(ctx, store, record)
		})
		if retry {
			failed = append(failed, batchItemFailure{ItemIdentifier: record.MessageId})
		}
	}
	return batchResponse{BatchItemFailures: failed}, nil
}

func persistRecord(ctx context.Context, store *activitylog.Store, record events.SQSMessage) lambdalog.Result {
	message, err := activitylog.DecodeMessage([]byte(record.Body))
	if err != nil {
		return lambdalog.Rejected("activity_log_message_rejected", "invalid_message", "error", err.Error()).Again()
	}
	identifyEvent(ctx, message.Event)

	insertStartedAt := time.Now()
	insertCtx, cancel := context.WithTimeout(ctx, databaseWriteTimeout)
	defer cancel()
	err = store.Insert(insertCtx, message.Event)
	insertMs := time.Since(insertStartedAt).Milliseconds()
	if err != nil {
		return lambdalog.Failed("activity_log_persistence_failed", "database_write", err,
			"event_type", message.Event.EventType,
			"timed_out", errors.Is(err, context.DeadlineExceeded),
			"insert_ms", insertMs,
		).Again()
	}
	return lambdalog.Completed("activity_log_record_completed", "event_type", message.Event.EventType, "insert_ms", insertMs)
}

// identifyEvent names the event and who and what it is about. The project comes from the event's
// payload when the event is about something inside a project.
func identifyEvent(ctx context.Context, event activitylog.Event) {
	ids := []any{
		"organization_id", event.OrganizationID,
		"event_id", event.ID,
		"target_kind", event.TargetKind,
		"target_id", event.TargetID,
	}
	if event.ActorUserID != nil {
		ids = append(ids, "user_id", *event.ActorUserID)
	}
	if event.ActorCredentialID != nil {
		ids = append(ids, "credential_id", *event.ActorCredentialID)
	}
	if event.TargetKind == "project" {
		ids = append(ids, "project_id", event.TargetID)
	}
	var payload struct {
		ProjectID any `json:"projectId"`
	}
	if json.Unmarshal(event.Payload, &payload) == nil {
		if projectID, ok := payload.ProjectID.(string); ok {
			ids = append(ids, "project_id", projectID)
		}
	}
	servicelog.Identify(ctx, ids...)
}

func (h *activityLogHandler) currentStore(ctx context.Context) (*activitylog.Store, error) {
	if h.database == nil {
		return h.store, nil
	}
	return h.database.currentStore(ctx)
}

func (d *databaseConnection) currentStore(ctx context.Context) (*activitylog.Store, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	startedAt := time.Now()

	databaseURL, err := d.provider.Load(ctx)
	if err != nil {
		return nil, fmt.Errorf("load database URL: %w", err)
	}
	if d.store != nil && databaseURL == d.databaseURL {
		return d.store, nil
	}

	poolConfig, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("invalid database URL: %w", err)
	}
	poolConfig.MaxConns = 2
	poolConfig.ConnConfig.ConnectTimeout = databaseConnectionTimeout
	d.log(ctx, "activity_log_database_connection_started", "database_url_target", summarizeDatabaseURL(databaseURL))
	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return nil, fmt.Errorf("create database connection pool: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, databaseConnectionTimeout)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		d.log(ctx, "activity_log_database_ping_failed", "host", poolConfig.ConnConfig.Host, "port", poolConfig.ConnConfig.Port, "error", err)
		return nil, fmt.Errorf(
			"database connection failed (host=%s port=%d): %w",
			poolConfig.ConnConfig.Host,
			poolConfig.ConnConfig.Port,
			err,
		)
	}

	oldPool := d.pool
	d.pool = pool
	d.store = activitylog.NewStore(pool)
	d.databaseURL = databaseURL
	if oldPool != nil {
		oldPool.Close()
	}
	d.log(ctx, "activity_log_database_connected",
		"host", poolConfig.ConnConfig.Host,
		"port", poolConfig.ConnConfig.Port,
		"database", poolConfig.ConnConfig.Database,
		"elapsed_ms", time.Since(startedAt).Milliseconds(),
	)
	return d.store, nil
}

func (d *databaseConnection) log(ctx context.Context, message string, args ...any) {
	if d.logger != nil {
		d.logger.InfoContext(ctx, message, args...)
	}
}

func summarizeDatabaseURL(raw string) string {
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Hostname() == "" {
		return "invalid"
	}
	port := parsed.Port()
	if port == "" {
		port = "5432"
	}
	database := strings.TrimPrefix(parsed.EscapedPath(), "/")
	return fmt.Sprintf("%s://%s:%s/%s", parsed.Scheme, parsed.Hostname(), port, database)
}

func newSecretBackedHandler(ctx context.Context, provider interface {
	Load(context.Context) (string, error)
}, logger *slog.Logger,
) (*activityLogHandler, func(), error) {
	database := &databaseConnection{provider: provider, logger: logger}
	if _, err := database.currentStore(ctx); err != nil {
		return nil, nil, err
	}
	return &activityLogHandler{logger: logger, database: database}, func() {
		database.mu.Lock()
		defer database.mu.Unlock()
		if database.pool != nil {
			database.pool.Close()
		}
	}, nil
}

func main() {
	logger := lambdalog.Setup("activity-log-lambda")
	secretConfig, err := secretstore.ConfigFromEnv()
	if err != nil {
		lambdalog.Fatal("load_secret_configuration", err)
	}
	awsConfig, err := config.LoadDefaultConfig(context.Background())
	if err != nil {
		lambdalog.Fatal("load_aws_configuration", err)
	}
	secretLoader, err := secretstore.NewLoader(awssecretsmanager.NewFromConfig(awsConfig), secretConfig)
	if err != nil {
		lambdalog.Fatal("configure_secret_loader", err)
	}

	initCtx, cancel := context.WithTimeout(context.Background(), databaseInitializationTimeout)
	defer cancel()
	handler, closePool, err := newSecretBackedHandler(initCtx, secretLoader, logger)
	if err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	defer closePool()

	lambda.Start(handler.Handle)
}
