package joblifecycle

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/jackc/pgx/v5"
)

// Billing for a finished job, as the web app's usage-control.ts keeps it: the usage_events row
// reserved when the job was created is marked succeeded and tracked in Autumn by feature_id, and
// the model tokens the job used are charged as AI credit on a row of their own.

// Usage feature IDs, as autumn-ids.ts names them.
const (
	FeatureTranslationJobs = "translation_jobs"
	FeatureAITokens        = autumn.AITokens
)

const (
	// autumnNotConfigured is the track error of a row left pending because Autumn has no key.
	autumnNotConfigured = "autumn_not_configured"
	// maxTrackErrorLength bounds a stored Autumn error, as autumnTrackErrorMessage does.
	maxTrackErrorLength = 500
	// aiTokensEventName is the Autumn event name of an AI credit row.
	aiTokensEventName = "ai_tokens.consumed"
	// translationJobCompletedEvent is the Autumn event name of a finished translation job.
	translationJobCompletedEvent = "translation_job.completed"
	// translationJobCompleteSource is the usage source of a finished job's AI credit.
	translationJobCompleteSource = "translation_job_complete"
	// sandboxGatewayModelID is the model a job without its own key is billed for:
	// `openai/${hyperlocaliseAgentModelId}` in cli-token-usage.ts.
	sandboxGatewayModelID = "openai/gpt-6-luna"
)

// Usage errors, as UsageControlError's codes.
var (
	ErrUsageEventNotFound        = errors.New("usage_event_not_found")
	ErrUsageEventNotTrackable    = errors.New("usage_event_not_trackable")
	ErrUsageReservationFailed    = errors.New("usage_event_reservation_failed")
	ErrAutumnTrackingFailed      = errors.New("autumn_usage_tracking_failed")
	ErrAICreditPricingNotDefined = errors.New("ai_credit_pricing_not_configured")
)

// Track results, as TrackUsageEventResult's statuses.
const (
	TrackAlreadyTracked = "already_tracked"
	TrackPending        = "tracking_pending"
	TrackSucceeded      = "tracking_succeeded"
)

// TokenUsage is the model tokens a job used, as CliTokenUsage. ModelID and CredentialSource are
// what it is billed as.
type TokenUsage struct {
	InputTokens       int    `json:"inputTokens"`
	OutputTokens      int    `json:"outputTokens"`
	TotalTokens       int    `json:"totalTokens"`
	CacheReadTokens   int    `json:"cacheReadTokens,omitempty"`
	CacheWriteTokens  int    `json:"cacheWriteTokens,omitempty"`
	ReasoningTokens   int    `json:"reasoningTokens,omitempty"`
	AudioInputTokens  int    `json:"audioInputTokens,omitempty"`
	AudioOutputTokens int    `json:"audioOutputTokens,omitempty"`
	ModelID           string `json:"modelId,omitempty"`
	CredentialSource  string `json:"credentialSource,omitempty"`
}

// Add sums two usages, as addCliTokenUsage: the first model and credential source seen win.
func (u *TokenUsage) Add(other *TokenUsage) *TokenUsage {
	if u == nil {
		return other
	}
	if other == nil {
		return u
	}
	sum := TokenUsage{
		InputTokens:       u.InputTokens + other.InputTokens,
		OutputTokens:      u.OutputTokens + other.OutputTokens,
		TotalTokens:       u.TotalTokens + other.TotalTokens,
		CacheReadTokens:   u.CacheReadTokens + other.CacheReadTokens,
		CacheWriteTokens:  u.CacheWriteTokens + other.CacheWriteTokens,
		ReasoningTokens:   u.ReasoningTokens + other.ReasoningTokens,
		AudioInputTokens:  u.AudioInputTokens + other.AudioInputTokens,
		AudioOutputTokens: u.AudioOutputTokens + other.AudioOutputTokens,
		ModelID:           firstNonEmpty(u.ModelID, other.ModelID),
		CredentialSource:  firstNonEmpty(u.CredentialSource, other.CredentialSource),
	}
	return &sum
}

// BYOKModel is the workspace's own model key a job ran on, as SandboxByokCredential names it.
type BYOKModel struct {
	// Provider is the LLM provider: openai, anthropic, gemini, groq or mistral.
	Provider string
	Model    string
}

// WithBillingMetadata ports withCliBillingMetadata: usage billed as the workspace's own model, or
// as the gateway model it names, or else the default one, when byok is nil.
func WithBillingMetadata(usage *TokenUsage, byok *BYOKModel) *TokenUsage {
	if usage == nil {
		return nil
	}
	billed := *usage
	if byok != nil {
		billed.ModelID = GatewayModelID(byok.Provider, byok.Model)
		billed.CredentialSource = CredentialSourceBYOK
	} else {
		billed.ModelID = firstNonEmpty(usage.ModelID, sandboxGatewayModelID)
		billed.CredentialSource = CredentialSourceGateway
	}
	return &billed
}

var gatewayProviderPrefix = map[string]string{
	"openai": "openai", "anthropic": "anthropic", "gemini": "google", "groq": "groq", "mistral": "mistral",
}

// GatewayModelID ports toVercelAiGatewayModelId: a provider and native model id as the gateway
// billing id.
func GatewayModelID(provider, model string) string {
	model = strings.TrimSpace(model)
	if model == "" {
		return model
	}
	if strings.Contains(model, "/") {
		separator := strings.Index(model, "/")
		if model[:separator] == "anthropic" {
			return "anthropic/" + anthropicNativeModelID(model[separator+1:])
		}
		return model
	}
	prefix := gatewayProviderPrefix[provider]
	if provider == "anthropic" {
		return prefix + "/" + anthropicNativeModelID(model)
	}
	return prefix + "/" + model
}

// anthropicNativeModelID turns claude-<family>-<major>-<minor> into claude-<family>-<major>.<minor>.
func anthropicNativeModelID(model string) string {
	if !strings.HasPrefix(strings.ToLower(model), "claude-") {
		return model
	}
	parts := strings.Split(model, "-")
	if len(parts) < 4 {
		return model
	}
	major, minor := parts[len(parts)-2], parts[len(parts)-1]
	if !isDigits(major) || !isDigits(minor) {
		return model
	}
	for _, part := range parts[1 : len(parts)-2] {
		if !isLowerAlnum(part) {
			return model
		}
	}
	return strings.Join(parts[:len(parts)-2], "-") + "-" + major + "." + minor
}

func isDigits(value string) bool {
	if value == "" {
		return false
	}
	for _, r := range value {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func isLowerAlnum(value string) bool {
	if value == "" {
		return false
	}
	for _, r := range strings.ToLower(value) {
		if (r < 'a' || r > 'z') && (r < '0' || r > '9') {
			return false
		}
	}
	return true
}

// ReserveUsageInput is a usage_events row to reserve.
type ReserveUsageInput struct {
	OrganizationID   string
	FeatureID        string
	OperationKey     string
	Source           string
	Quantity         int
	Dimensions       map[string]any
	ModelID          string
	CredentialSource string
	JobID            string
	InteractionID    string
}

// ReserveUsageEvent ports reserveUsageEvent: it reserves the operation's row, or finds the one
// already reserved, and returns its id. The first AI token row starts Reports for the workspace.
func (s *Store) ReserveUsageEvent(ctx context.Context, db DB, input ReserveUsageInput) (string, error) {
	id, _, err := s.reserveUsageEvent(ctx, db, input)
	return id, err
}

// reserveUsageEvent also says whether this call wrote the row. It waits for another attempt that
// is writing the same row.
func (s *Store) reserveUsageEvent(ctx context.Context, db DB, input ReserveUsageInput) (id string, inserted bool, err error) {
	quantity := input.Quantity
	if quantity == 0 {
		quantity = 1
	}
	dimensions := input.Dimensions
	if dimensions == nil {
		dimensions = map[string]any{}
	}
	encoded, err := encodeJSON(dimensions)
	if err != nil {
		return "", false, err
	}
	var createdAt time.Time
	err = db.QueryRow(ctx, `
        insert into usage_events (organization_id, feature_id, operation_key, source, quantity, dimensions, model_id,
            credential_source, job_id, interaction_id)
        values ($1::uuid, $2::usage_feature_id, $3, $4, $5, $6::jsonb, nullif($7, ''), nullif($8, ''), nullif($9, ''), nullif($10, '')::uuid)
        on conflict (operation_key) do nothing
        returning id::text, created_at`,
		input.OrganizationID, input.FeatureID, input.OperationKey, input.Source, quantity, encoded, input.ModelID,
		input.CredentialSource, input.JobID, input.InteractionID).Scan(&id, &createdAt)
	if err == nil {
		if input.FeatureID == FeatureAITokens {
			s.startReportingAtAIUse(ctx, db, input.OrganizationID, createdAt)
		}
		return id, true, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", false, fmt.Errorf("reserve usage event: %w", err)
	}
	err = db.QueryRow(ctx, `select id::text from usage_events where operation_key = $1`, input.OperationKey).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, fmt.Errorf("%w: %s", ErrUsageReservationFailed, input.OperationKey)
	}
	if err != nil {
		return "", false, fmt.Errorf("read usage event: %w", err)
	}
	return id, false, nil
}

// startReportingAtAIUse ports startReportingAtAiUse: Reports starts at a workspace's first AI
// token row. The earliest records are looked for only while the workspace has no start: that reads
// its whole Reports history. Billing calls it, so it never fails.
func (s *Store) startReportingAtAIUse(ctx context.Context, db DB, organizationID string, recordedAt time.Time) {
	if _, err := db.Exec(ctx, `
        insert into reporting_workspaces (organization_id, started_at)
        select $1::uuid, coalesce(least(
            (select min(created_at) from reporting_analyses where organization_id = $1::uuid),
            (select min(created_at) from reporting_activity where organization_id = $1::uuid),
            (select min(created_at) from reporting_costs where organization_id = $1::uuid),
            $2::timestamptz
        ), now())
        where not exists (select 1 from reporting_workspaces where organization_id = $1::uuid)
        on conflict (organization_id) do nothing`, organizationID, recordedAt); err != nil {
		s.logger().ErrorContext(ctx, "reporting_start_failed", "organization_id", organizationID, "error", errorName(err))
	}
}

// markUsageEventSucceeded ports markUsageEventSucceededByOperationKey.
func markUsageEventSucceeded(ctx context.Context, db DB, operationKey string, quantity int, dimensions map[string]any) error {
	encoded, err := encodeJSON(dimensions)
	if err != nil {
		return err
	}
	tag, err := db.Exec(ctx, `
        update usage_events set status = 'succeeded', autumn_track_error = null, quantity = $2, dimensions = $3::jsonb,
            updated_at = now()
        where operation_key = $1`, operationKey, quantity, encoded)
	if err != nil {
		return fmt.Errorf("mark usage event succeeded: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("%w: %s", ErrUsageEventNotFound, operationKey)
	}
	return nil
}

type usageEventRow struct {
	id, organizationID, featureID, status, source string
	quantity                                      int
	jobID, interactionID, eventName               *string
}

func readUsageEvent(ctx context.Context, db DB, operationKey string) (usageEventRow, error) {
	var row usageEventRow
	err := db.QueryRow(ctx, `
        select id::text, organization_id::text, feature_id::text, status::text, source, quantity, job_id,
            interaction_id::text, nullif(btrim(dimensions->>'autumn_event_name'), '')
        from usage_events where operation_key = $1`, operationKey).Scan(
		&row.id, &row.organizationID, &row.featureID, &row.status, &row.source, &row.quantity, &row.jobID,
		&row.interactionID, &row.eventName)
	if errors.Is(err, pgx.ErrNoRows) {
		return usageEventRow{}, fmt.Errorf("%w: %s", ErrUsageEventNotFound, operationKey)
	}
	if err != nil {
		return usageEventRow{}, fmt.Errorf("read usage event: %w", err)
	}
	return row, nil
}

func canTrackStatus(status string) bool {
	return status == "succeeded" || status == "tracking_pending" || status == "tracking_failed"
}

func (s *Store) autumnConfigured() bool {
	return s.Autumn != nil && s.Autumn.HasSecretKey()
}

func setUsageStatus(ctx context.Context, db DB, id, status string, trackError *string) error {
	_, err := db.Exec(ctx, `update usage_events set status = $2::usage_event_status, autumn_track_error = $3, updated_at = now() where id = $1::uuid`,
		id, status, trackError)
	if err != nil {
		return fmt.Errorf("update usage event: %w", err)
	}
	return nil
}

func trackErrorMessage(err error) string {
	message := err.Error()
	if len(message) > maxTrackErrorLength {
		message = message[:maxTrackErrorLength]
	}
	return message
}

// TrackUsageEvent ports trackUsageEventInAutumnByOperationKey: it tracks a succeeded row in Autumn
// by its feature_id, with the named event in its properties.
func (s *Store) TrackUsageEvent(ctx context.Context, db DB, operationKey string) (string, error) {
	event, err := readUsageEvent(ctx, db, operationKey)
	if err != nil {
		return "", err
	}
	if event.status == TrackSucceeded {
		return TrackAlreadyTracked, nil
	}
	if !canTrackStatus(event.status) {
		return "", fmt.Errorf("%w: usage event %s must be succeeded before tracking, got %s", ErrUsageEventNotTrackable, operationKey, event.status)
	}
	if !s.autumnConfigured() {
		reason := autumnNotConfigured
		if err := setUsageStatus(ctx, db, event.id, TrackPending, &reason); err != nil {
			return "", err
		}
		return TrackPending, nil
	}
	if err := setUsageStatus(ctx, db, event.id, TrackPending, nil); err != nil {
		return "", err
	}
	properties := map[string]any{
		"operation_key":  operationKey,
		"source":         event.source,
		"job_id":         event.jobID,
		"interaction_id": event.interactionID,
	}
	if event.eventName != nil {
		properties["event_name"] = *event.eventName
	}
	trackErr := s.Autumn.Track(ctx, autumn.TrackRequest{
		CustomerID:     event.organizationID,
		FeatureID:      event.featureID,
		Value:          float64(event.quantity),
		IdempotencyKey: operationKey,
		Properties:     properties,
	})
	if status, ok := autumn.HTTPStatus(trackErr); ok && status == http.StatusConflict {
		trackErr = nil
	}
	if trackErr != nil {
		message := trackErrorMessage(trackErr)
		if status, ok := autumn.HTTPStatus(trackErr); ok {
			message = fmt.Sprintf("Autumn usage tracking failed with HTTP %d", status)
		}
		if err := setUsageStatus(ctx, db, event.id, "tracking_failed", &message); err != nil {
			return "", err
		}
		return "", fmt.Errorf("%w: %s", ErrAutumnTrackingFailed, message)
	}
	if _, err := db.Exec(ctx, `
        update usage_events set status = 'tracking_succeeded', autumn_tracked_at = now(), autumn_track_error = null,
            updated_at = now()
        where id = $1::uuid`, event.id); err != nil {
		return "", fmt.Errorf("update usage event: %w", err)
	}
	return TrackSucceeded, nil
}

// AICreditInput is model tokens to charge as AI credit.
type AICreditInput struct {
	OrganizationID     string
	ParentOperationKey string
	// OperationKeySuffix keeps the charges of one operation on several models apart.
	OperationKeySuffix string
	TokenUsage         TokenUsage
	Source             string
	ModelID            string
	// CredentialSource is gateway (charged) or byok ($0). Empty means gateway.
	CredentialSource string
	JobID            string
	InteractionID    string
	Dimensions       map[string]any
	// Metered leaves the charge to the billing service.
	Metered bool
}

// TrackAICredit ports trackAiCreditUsageInAutumn: the tokens get a row of their own, keyed by the
// parent operation, and Autumn prices them from the model and token counts. Workspace keys are $0.
func (s *Store) TrackAICredit(ctx context.Context, db DB, input AICreditInput) (string, error) {
	if input.TokenUsage.TotalTokens <= 0 {
		return TrackAlreadyTracked, nil
	}
	operationKey := input.ParentOperationKey + ":ai_tokens"
	if input.OperationKeySuffix != "" {
		operationKey += ":" + input.OperationKeySuffix
	}
	if input.ModelID == "" {
		return "", fmt.Errorf("%w: AI credit pricing is not configured for %s", ErrAICreditPricingNotDefined, input.Source)
	}
	credentialSource := input.CredentialSource
	if credentialSource == "" {
		credentialSource = CredentialSourceGateway
	}
	dimensions := map[string]any{}
	for key, value := range input.Dimensions {
		dimensions[key] = value
	}
	dimensions["autumn_event_name"] = aiTokensEventName
	dimensions["unit"] = "model_tokens"
	dimensions["input_tokens"] = input.TokenUsage.InputTokens
	dimensions["output_tokens"] = input.TokenUsage.OutputTokens
	dimensions["parent_operation_key"] = input.ParentOperationKey
	reservation := ReserveUsageInput{
		OrganizationID:   input.OrganizationID,
		FeatureID:        FeatureAITokens,
		OperationKey:     operationKey,
		Source:           input.Source,
		Quantity:         input.TokenUsage.TotalTokens,
		Dimensions:       dimensions,
		ModelID:          input.ModelID,
		CredentialSource: credentialSource,
		JobID:            input.JobID,
		InteractionID:    input.InteractionID,
	}
	if input.Metered {
		if metered, err := s.meterAICredit(ctx, reservation, input.TokenUsage); err != nil {
			return "", err
		} else if metered {
			return TrackSucceeded, nil
		}
	}
	if _, err := s.ReserveUsageEvent(ctx, db, reservation); err != nil {
		return "", err
	}
	// An earlier or overlapping attempt may have recorded the work when the flag was on.
	if metered, err := isMetered(ctx, db, operationKey); err != nil {
		return "", err
	} else if metered {
		return TrackSucceeded, nil
	}
	// Marking the row succeeded clears that it was charged, and Autumn's token charge has no
	// idempotency key: a finished charge that is repeated has to stop here.
	reserved, err := readUsageEvent(ctx, db, operationKey)
	if err != nil {
		return "", err
	}
	if reserved.status == TrackSucceeded {
		return TrackAlreadyTracked, nil
	}
	if err := markUsageEventSucceeded(ctx, db, operationKey, input.TokenUsage.TotalTokens, dimensions); err != nil {
		return "", err
	}
	return s.trackAITokens(ctx, db, operationKey, input.OrganizationID, input.ModelID, credentialSource, input.TokenUsage)
}

// trackAITokens ports trackAiTokensInAutumnByOperationKey.
func (s *Store) trackAITokens(ctx context.Context, db DB, operationKey, organizationID, modelID, credentialSource string, usage TokenUsage) (string, error) {
	event, err := readUsageEvent(ctx, db, operationKey)
	if err != nil {
		return "", err
	}
	if event.status == TrackSucceeded {
		return TrackAlreadyTracked, nil
	}
	if !canTrackStatus(event.status) {
		return "", fmt.Errorf("%w: usage event %s must be succeeded before tracking, got %s", ErrUsageEventNotTrackable, operationKey, event.status)
	}
	if credentialSource == CredentialSourceBYOK {
		if _, err := db.Exec(ctx, `
            update usage_events set status = 'tracking_succeeded', amount_usd = $2::numeric, model_id = $3,
                autumn_track_error = null, updated_at = now()
            where id = $1::uuid`, event.id, usdAmount(0), modelID); err != nil {
			return "", fmt.Errorf("update usage event: %w", err)
		}
		return TrackSucceeded, nil
	}
	if !s.autumnConfigured() {
		reason := autumnNotConfigured
		if err := setUsageStatus(ctx, db, event.id, TrackPending, &reason); err != nil {
			return "", err
		}
		return TrackPending, nil
	}
	if _, err := db.Exec(ctx, `
        update usage_events set status = 'tracking_pending', autumn_track_error = null, model_id = $2, updated_at = now()
        where id = $1::uuid`, event.id, modelID); err != nil {
		return "", fmt.Errorf("update usage event: %w", err)
	}
	charged, trackErr := s.Autumn.TrackTokensCharged(ctx, billableTokens(organizationID, modelID, usage))
	if trackErr != nil {
		message := trackErrorMessage(trackErr)
		if err := setUsageStatus(ctx, db, event.id, "tracking_failed", &message); err != nil {
			return "", err
		}
		return "", fmt.Errorf("%w: %s", ErrAutumnTrackingFailed, message)
	}
	if _, err := db.Exec(ctx, `
        update usage_events set status = 'tracking_succeeded', amount_usd = $2::numeric, autumn_tracked_at = now(),
            autumn_track_error = null, updated_at = now()
        where id = $1::uuid`, event.id, usdAmount(charged.ChargedUSD())); err != nil {
		return "", fmt.Errorf("update usage event: %w", err)
	}
	return TrackSucceeded, nil
}

// billableTokens ports billableAutumnTokenUsage for a gateway charge: zero counts are left out.
func billableTokens(organizationID, modelID string, usage TokenUsage) autumn.TrackTokensRequest {
	optional := func(value int) *int {
		if value <= 0 {
			return nil
		}
		return &value
	}
	return autumn.TrackTokensRequest{
		CustomerID:        organizationID,
		ModelID:           modelID,
		InputTokens:       usage.InputTokens,
		OutputTokens:      usage.OutputTokens,
		CacheReadTokens:   optional(usage.CacheReadTokens),
		CacheWriteTokens:  optional(usage.CacheWriteTokens),
		ReasoningTokens:   optional(usage.ReasoningTokens),
		AudioInputTokens:  optional(usage.AudioInputTokens),
		AudioOutputTokens: optional(usage.AudioOutputTokens),
	}
}

// usdAmount ports normalizeUsdAmount of a positive number: nine decimals, never negative.
func usdAmount(value float64) string {
	if math.IsNaN(value) || math.IsInf(value, 0) || value < 0 {
		value = 0
	}
	return strconv.FormatFloat(value, 'f', 9, 64)
}

// BillableUsageInput is a finished operation to bill.
type BillableUsageInput struct {
	OrganizationID string
	OperationKey   string
	// AutumnEventName is stored in the row's dimensions and sent as the event_name property.
	AutumnEventName string
	// Unit is the row's unit when no tokens were used. Empty means "unit".
	Unit string
	// TokenUsage, when it has tokens, is charged as AI credit. Its ModelID and CredentialSource
	// say what it is billed as.
	TokenUsage *TokenUsage
	// OtherModelUsage is the tokens of the other models, each charged apart.
	OtherModelUsage []TokenUsage
	// RunKey tells the runs of a retried operation apart: the operation counts once, but each run
	// is charged for its own tokens. Empty for an operation that ran once.
	RunKey        string
	JobID         string
	InteractionID string
	// AICreditSource is the AI credit row's source. Empty means ai_token_usage.
	AICreditSource string
	Dimensions     map[string]any
	// Metered leaves the AI credit charge to the billing service.
	Metered bool
}

// CompleteAndTrackBillableUsage ports completeAndTrackBillableUsage: the reserved row is marked
// succeeded (quantity 1) and tracked in Autumn by feature_id, and the tokens are charged as AI
// credit. An AI credit failure is returned after the feature usage was tracked.
func (s *Store) CompleteAndTrackBillableUsage(ctx context.Context, db DB, input BillableUsageInput) (string, error) {
	type charge struct {
		usage  TokenUsage
		suffix string
	}
	var charges []charge
	if input.TokenUsage != nil && input.TokenUsage.TotalTokens > 0 {
		charges = append(charges, charge{usage: *input.TokenUsage})
	}
	for _, usage := range input.OtherModelUsage {
		if usage.TotalTokens > 0 {
			charges = append(charges, charge{usage: usage, suffix: modelUsageKeySuffix(usage)})
		}
	}
	if input.RunKey != "" {
		for i := range charges {
			charges[i].suffix = strings.TrimSuffix("run:"+input.RunKey+":"+charges[i].suffix, ":")
		}
	}
	unit := input.Unit
	if unit == "" {
		unit = "unit"
	}
	dimensions := map[string]any{}
	for key, value := range input.Dimensions {
		dimensions[key] = value
	}
	dimensions["autumn_event_name"] = input.AutumnEventName
	dimensions["unit"] = unit
	dimensions["input_tokens"] = nil
	dimensions["output_tokens"] = nil
	if len(charges) > 0 {
		inputTokens, outputTokens := 0, 0
		for _, charge := range charges {
			inputTokens += charge.usage.InputTokens
			outputTokens += charge.usage.OutputTokens
		}
		dimensions["unit"] = "model_tokens"
		dimensions["input_tokens"] = inputTokens
		dimensions["output_tokens"] = outputTokens
	}
	reserved, err := readUsageEvent(ctx, db, input.OperationKey)
	if err != nil {
		return "", err
	}
	// Marking the row succeeded clears that it was counted: a retried operation counts only once.
	status := TrackAlreadyTracked
	var trackErr error
	if reserved.status != TrackSucceeded {
		if err := markUsageEventSucceeded(ctx, db, input.OperationKey, 1, dimensions); err != nil {
			return "", err
		}
		status, trackErr = s.TrackUsageEvent(ctx, db, input.OperationKey)
	}
	source := input.AICreditSource
	if source == "" {
		source = "ai_token_usage"
	}
	// A charge that fails must not stop the ones for the other models.
	var chargeErr error
	for _, charge := range charges {
		if _, err := s.TrackAICredit(ctx, db, AICreditInput{
			OrganizationID:     input.OrganizationID,
			ParentOperationKey: input.OperationKey,
			OperationKeySuffix: charge.suffix,
			TokenUsage:         charge.usage,
			Source:             source,
			ModelID:            charge.usage.ModelID,
			CredentialSource:   charge.usage.CredentialSource,
			JobID:              input.JobID,
			InteractionID:      input.InteractionID,
			Metered:            input.Metered,
		}); err != nil {
			s.logger().ErrorContext(ctx, "ai_credit_tracking_failed", "organization_id", input.OrganizationID,
				"operation_key", input.OperationKey, "error", err)
			chargeErr = errors.Join(chargeErr, err)
		}
	}
	if chargeErr != nil {
		return "", chargeErr
	}
	return status, trackErr
}

// modelUsageKeySuffix ports modelUsageKeySuffix: it tells the charges of one operation on several
// models apart.
func modelUsageKeySuffix(usage TokenUsage) string {
	return firstNonEmpty(usage.CredentialSource, CredentialSourceGateway) + ":" + firstNonEmpty(usage.ModelID, "unknown")
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if value != "" {
			return value
		}
	}
	return ""
}
