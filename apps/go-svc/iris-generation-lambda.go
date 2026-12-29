package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"strings"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-lambda-go/lambda"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/dbtrace"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/postgres"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	secretstore "github.com/hyperlocalise/hyperlocalise/internal/secretsmanager"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
	"github.com/workos/workos-go/v11"
)

// The iris-generation Lambda runs the jobs that go-svc queues. It is go-svc's own program, started
// by the Lambda runtime: the generation code is shared with the chat and localisation routes, so
// both always have the same version of it. A schedule invokes it too, to send lost jobs again.

const (
	irisLambdaInitTimeout = 20 * time.Second
	// irisLambdaDBConns is enough for one job: it checks a switch, and later saves its charge.
	irisLambdaDBConns = 2
	// irisLambdaRetryWait is the wait before another try. The queue's own wait is much longer,
	// because it must outlast the longest job.
	irisLambdaRetryWait        = 10 * time.Second
	irisLambdaRetryWaitTimeout = 3 * time.Second

	// Secret references, each read from NAME_ARN and NAME_KEY.
	irisSecretAIGateway  = "AI_GATEWAY"
	irisSecretOpenAI     = "OPENAI_API_KEY"
	irisSecretElevenLabs = "ELEVENLABS_API_KEY"
	irisSecretFal        = "FAL_KEY"
	irisSecretAutumn     = "AUTUMN_API_KEY"
	irisSecretWorkOS     = "WORKOS_API_KEY"
)

// newIrisGenerationAPI returns the API without its stores, meter and queue.
func newIrisGenerationAPI(keys irisProviderKeys) *irisGenerationAPI {
	provider := newIrisGenerationProvider(keys)
	api := &irisGenerationAPI{provider: provider, voices: irisVoiceLibraryFrom(provider), text: newIrisTextModel(keys)}
	if gateway := newIrisGatewayProvider(keys.gateway); gateway != nil {
		api.gatewayCosts = gateway
		api.dictation = gateway
	}
	return api
}

func runIrisGenerationLambda() {
	logger := lambdalog.Setup("iris-generation-lambda")
	ctx, cancel := context.WithTimeout(context.Background(), irisLambdaInitTimeout)
	defer cancel()

	config, err := awsconfig.LoadDefaultConfig(ctx)
	if err != nil {
		lambdalog.Fatal("load_aws_configuration", err)
	}
	secrets := awssecretsmanager.NewFromConfig(config)
	values, err := loadIrisLambdaSecrets(ctx, secrets)
	if err != nil {
		lambdalog.Fatal("load_secrets", err)
	}
	queue, err := newIrisGenerationQueue(ctx)
	if err != nil {
		lambdalog.Fatal("configure_queue", err)
	}
	sqsQueue, ok := queue.(*pipeline.SQSQueue)
	if !ok {
		lambdalog.FatalEnv(irisGenerationQueueURLEnv)
	}

	api := newIrisGenerationAPI(irisProviderKeys{
		gateway:    values[irisSecretAIGateway],
		openai:     values[irisSecretOpenAI],
		elevenlabs: values[irisSecretElevenLabs],
		fal:        values[irisSecretFal],
	})
	api.queue = sqsQueue
	if api.objects, err = configureObjectStorage(ctx); err != nil {
		lambdalog.Fatal("configure_object_storage", err)
	}
	if api.objects == nil {
		lambdalog.FatalEnv("OBJECT_STORAGE_LOCATIONS")
	}
	meter, err := autumn.NewClient(autumn.Config{SecretKey: values[irisSecretAutumn], BaseURL: os.Getenv("AUTUMN_API_URL")})
	if err != nil {
		lambdalog.Fatal("configure_billing", err)
	}
	api.meter = meter

	databaseConfig, err := secretstore.ConfigFromEnv()
	if err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	loader, err := secretstore.NewLoader(secrets, databaseConfig)
	if err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	databaseURL, err := loader.Load(ctx)
	if err != nil {
		lambdalog.Fatal("connect_database", err)
	}
	pool, err := postgres.NewPoolWithLimit(ctx, databaseURL, irisLambdaDBConns)
	if err != nil {
		// The error can quote the URL.
		lambdalog.Fatal("connect_database", errors.New("invalid database URL"))
	}
	defer pool.Close()
	traced := dbtrace.Wrap(pool)
	api.pool = traced
	api.usageBilling = newWorkosUsageBillingFlag(traced, workos.NewClient(values[irisSecretWorkOS], workos.WithBaseURL(publicauth.WorkOSAPIBaseURL())))

	lambda.Start((&irisGenerationHandler{logger: logger, api: api, retryAfter: sqsQueue.RetryAfter}).Handle)
}

// loadIrisLambdaSecrets reads the keys that go-svc gets as environment variables. All are required:
// without one, jobs would fail or go uncharged.
func loadIrisLambdaSecrets(ctx context.Context, secrets secretstore.API) (map[string]string, error) {
	names := []string{irisSecretAIGateway, irisSecretOpenAI, irisSecretElevenLabs, irisSecretFal, irisSecretAutumn, irisSecretWorkOS}
	configs, err := secretstore.ConfigsFromEnv(names...)
	if err != nil {
		return nil, err
	}
	collection, err := secretstore.NewCollection(secrets, configs)
	if err != nil {
		return nil, err
	}
	values := make(map[string]string, len(names))
	for _, name := range names {
		value, err := collection.Load(ctx, name)
		if err != nil {
			return nil, fmt.Errorf("load %s secret: %w", name, err)
		}
		values[name] = strings.TrimSpace(value)
	}
	return values, nil
}

type irisGenerationHandler struct {
	logger *slog.Logger
	api    *irisGenerationAPI
	// retryAfter makes a message come back after wait instead of the queue's own wait.
	retryAfter func(ctx context.Context, receiptHandle string, wait time.Duration) error
}

// Handle runs the jobs of a batch, or sweeps when the schedule invokes the function.
func (h *irisGenerationHandler) Handle(ctx context.Context, payload json.RawMessage) (events.SQSEventResponse, error) {
	response := events.SQSEventResponse{BatchItemFailures: []events.SQSBatchItemFailure{}}
	var batch events.SQSEvent
	if err := json.Unmarshal(payload, &batch); err != nil {
		return response, errors.New("unreadable event")
	}
	if len(batch.Records) == 0 {
		return response, h.sweep(ctx)
	}
	for _, record := range batch.Records {
		retry := lambdalog.Message(ctx, h.logger, record, func(ctx context.Context) lambdalog.Result {
			result := h.work(ctx, record)
			if result.Retry {
				h.retrySoon(ctx, record)
			}
			return result
		})
		if retry {
			response.BatchItemFailures = append(response.BatchItemFailures, events.SQSBatchItemFailure{ItemIdentifier: record.MessageId})
		}
	}
	return response, nil
}

func (h *irisGenerationHandler) work(ctx context.Context, record events.SQSMessage) lambdalog.Result {
	message, err := decodeIrisGenerationMessage(record.Body)
	if err != nil {
		// A message this worker cannot read will never be readable: drop it.
		return lambdalog.Rejected("iris_generation_message_rejected", "invalid_message")
	}
	servicelog.Identify(ctx, "organization_id", message.OrganizationID, "job_id", message.JobID)
	run := h.api.runJob(ctx, message.OrganizationID, message.JobID)
	switch {
	case run.Err != nil:
		return lambdalog.Failed("iris_generation_failed", "storage", run.Err).AgainUnless(false)
	case run.Status == "":
		// If a worker that has the job dies, the sweep sends the job again.
		return lambdalog.Skipped("iris_generation_skipped", run.Reason)
	case run.Status != "failed":
		return lambdalog.Completed("iris_generation_" + run.Status)
	case run.Code == irisCodeExhausted || run.Code == irisCodePanicked:
		return lambdalog.FailedCode("iris_generation_failed", "generate", run.Code, nil)
	}
	// The provider or the request was the cause. The person sees why.
	return lambdalog.Refused("iris_generation_refused", "generate", strings.ToLower(run.Code))
}

func (h *irisGenerationHandler) sweep(ctx context.Context) error {
	var err error
	lambdalog.Invocation(ctx, h.logger, func(ctx context.Context) lambdalog.Result {
		sweepCtx, cancel := context.WithTimeout(ctx, irisRecoveryTimeout)
		defer cancel()
		var swept irisSwept
		swept, err = h.api.recoverPending(sweepCtx)
		counts := []any{"resent", swept.Resent, "removed", swept.Removed, "failed", swept.Failed}
		if err == nil && swept.Failed > 0 {
			err = errors.New("some jobs could not be looked at or sent")
		}
		if err != nil {
			return lambdalog.Failed("iris_generation_sweep_failed", "sweep", err, counts...)
		}
		return lambdalog.Completed("iris_generation_sweep_completed", counts...)
	})
	return err
}

func (h *irisGenerationHandler) retrySoon(ctx context.Context, record events.SQSMessage) {
	retryCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), irisLambdaRetryWaitTimeout)
	defer cancel()
	if err := h.retryAfter(retryCtx, record.ReceiptHandle, irisLambdaRetryWait); err != nil {
		// The sweep sends another message long before this one comes back.
		h.logger.WarnContext(ctx, "iris_generation_retry_soon_failed", "error_code", "sqs", "error", err)
	}
}
