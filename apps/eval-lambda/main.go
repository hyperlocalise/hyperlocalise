// Command eval-lambda works through eval runs: it compares two versions, each a model with its
// prompt settings, on a project's own approved translations.
//
// One queue feeds it. A prepare message reads what the prompts need and splits the run's test set
// into chunks. A chunk message translates its strings with both versions, checks the answers, and
// has a third model pick the better one of each pair. The chunk that settles last writes the run's
// result. A schedule invokes the same function to send lost chunks again and to end stuck runs.
//
// The work itself is in internal/evals.
package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/hyperlocalise/hyperlocalise/internal/webworkflow"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// Secret references, each read from NAME_ARN and NAME_KEY.
	aiGatewaySecretName      = "AI_GATEWAY"
	autumnSecretName         = "AUTUMN_API_KEY"
	cookiePasswordSecretName = "WORKOS_COOKIE_PASSWORD"

	databaseConnectionTimeout     = 5 * time.Second
	databaseInitializationTimeout = 20 * time.Second
	// Each model call first counts itself, so a few of them query at once.
	databaseMaxConns = 4
	guidelineTimeout = 10 * time.Second

	defaultConcurrency = 8
	// modelTime leaves the Lambda's 5-minute timeout room to save what was answered.
	modelTime = 4 * time.Minute
)

func main() {
	logger := lambdalog.Setup("eval-lambda")
	ctx, cancel := context.WithTimeout(context.Background(), databaseInitializationTimeout)
	defer cancel()

	awsConfig, err := config.LoadDefaultConfig(ctx)
	if err != nil {
		lambdalog.Fatal("load_aws_configuration", err)
	}
	secrets := awssecretsmanager.NewFromConfig(awsConfig)
	pool, err := openDatabase(ctx, secrets)
	if err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	defer pool.Close()

	queueURL := strings.TrimSpace(os.Getenv("EVAL_QUEUE_URL"))
	if queueURL == "" {
		lambdalog.FatalEnv("EVAL_QUEUE_URL")
	}
	gatewayKey, err := loadSecret(ctx, secrets, aiGatewaySecretName, true)
	if err != nil {
		lambdalog.Fatal("configure_translator", err)
	}
	tool, err := translator.NewWithProviders(translator.NewAIGatewayProviderWithCredentials(os.Getenv("AI_GATEWAY_BASE_URL"), gatewayKey))
	if err != nil {
		lambdalog.Fatal("configure_translator", err)
	}
	autumnKey, err := loadSecret(ctx, secrets, autumnSecretName, true)
	if err != nil {
		lambdalog.Fatal("configure_billing", err)
	}
	autumnClient, err := autumn.NewClient(autumn.Config{SecretKey: autumnKey, BaseURL: os.Getenv("AUTUMN_API_URL")})
	if err != nil {
		lambdalog.Fatal("configure_billing", err)
	}
	cookiePassword, err := loadSecret(ctx, secrets, cookiePasswordSecretName, true)
	if err != nil {
		lambdalog.Fatal("configure_guidelines", err)
	}
	guidelineBaseURL := strings.TrimSpace(os.Getenv("GO_SVC_BASE_URL"))
	if guidelineBaseURL == "" {
		lambdalog.FatalEnv("GO_SVC_BASE_URL")
	}

	queue := &pipeline.SQSQueue{Client: sqs.NewFromConfig(awsConfig), QueueURL: queueURL}
	handler := &evalHandler{
		logger: logger,
		worker: &evals.Worker{
			Pool:      pool,
			Translate: tool.Translate,
			// Lara, DeepL and Google Translate. Without the address, runs with them are refused.
			Engine: evals.WebEngine(webworkflow.Client{BaseURL: webworkflow.BaseURLFromEnv(), CookiePassword: cookiePassword}),
			Autumn: autumnClient,
			Guidelines: &promptctx.GuidelineClient{
				BaseURL:      guidelineBaseURL,
				ServiceToken: promptctx.ServiceToken(cookiePassword),
				HTTPClient:   &http.Client{Timeout: guidelineTimeout},
			},
			Concurrency: intFromEnv("EVAL_CONCURRENCY", defaultConcurrency),
			ModelTime:   modelTime,
		},
		queue:       queue,
		retryAfter:  queue.RetryAfter,
		maxReceives: intFromEnv("EVAL_MAX_RECEIVES", defaultMaxReceives),
	}
	lambda.Start(handler.Handle)
}

func openDatabase(ctx context.Context, secrets secretstore.API) (*pgxpool.Pool, error) {
	secretConfig, err := secretstore.ConfigFromEnv()
	if err != nil {
		return nil, err
	}
	loader, err := secretstore.NewLoader(secrets, secretConfig)
	if err != nil {
		return nil, err
	}
	databaseURL, err := loader.Load(ctx)
	if err != nil {
		return nil, fmt.Errorf("load database URL: %w", err)
	}
	poolConfig, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, errors.New("invalid database URL")
	}
	poolConfig.MaxConns = databaseMaxConns
	poolConfig.ConnConfig.ConnectTimeout = databaseConnectionTimeout
	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return nil, fmt.Errorf("create database connection pool: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("database connection failed: %w", err)
	}
	return pool, nil
}

// loadSecret reads a secret from Secrets Manager through NAME_ARN and NAME_KEY. An optional
// secret whose NAME_ARN is unset reads as "".
func loadSecret(ctx context.Context, secrets secretstore.API, name string, required bool) (string, error) {
	if !required && strings.TrimSpace(os.Getenv(name+"_ARN")) == "" {
		return "", nil
	}
	configs, err := secretstore.ConfigsFromEnv(name)
	if err != nil {
		return "", err
	}
	collection, err := secretstore.NewCollection(secrets, configs)
	if err != nil {
		return "", err
	}
	value, err := collection.Load(ctx, name)
	if err != nil {
		return "", fmt.Errorf("load %s secret", name)
	}
	return strings.TrimSpace(value), nil
}

func intFromEnv(name string, fallback int) int {
	value, err := strconv.Atoi(strings.TrimSpace(os.Getenv(name)))
	if err != nil || value < 1 {
		return fallback
	}
	return value
}
