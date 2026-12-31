package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
)

const (
	irisMinAICreditUSD = 0.01
	irisCleanupTimeout = 5 * time.Second
	// irisSaveTimeout is how long a finished generation may take to store.
	irisSaveTimeout = time.Minute
	// irisMaxAttempts is how often a job is started before it fails, so one that takes the
	// service down with it does not do so forever.
	irisMaxAttempts     = 3
	irisGenerationPath  = orgRoutePrefix + "/iris"
	irisEstimateUnitUSD = "usd"

	irisCreditVendorGateway    = "gateway"
	irisCreditVendorFal        = "fal"
	irisCreditVendorElevenLabs = "elevenlabs"

	defaultIrisFalImageCreditModel          = "custom/hyperlocalise-fal-image"
	defaultIrisFalVideoCreditModel          = "custom/hyperlocalise-fal-video"
	defaultIrisElevenLabsSecondCreditModel  = "custom/hyperlocalise-elevenlabs-second"
	defaultIrisElevenLabsMinuteCreditModel  = "custom/hyperlocalise-elevenlabs-minute"
	defaultIrisElevenLabsDubbingCreditModel = "custom/hyperlocalise-elevenlabs-dubbing"
)

type irisUsageMeter interface {
	Check(context.Context, autumn.CheckRequest) (autumn.CheckResponse, error)
	CheckAICredit(ctx context.Context, organizationID string, requiredUSD float64) (autumn.CheckResponse, error)
	Track(context.Context, autumn.TrackRequest) error
	TrackTokensCharged(context.Context, autumn.TrackTokensRequest) (autumn.TrackTokensResponse, error)
}

type irisCreditConfig struct {
	FalImageModelID          string
	FalVideoModelID          string
	FalAudioModelID          string
	ElevenLabsSecondModelID  string
	ElevenLabsMinuteModelID  string
	ElevenLabsDubbingModelID string
	// USDModelID is the custom model priced at $1 per million output tokens
	// that carries a dollar amount to Autumn as micro-dollars.
	USDModelID string
}

type irisOrgScope struct {
	OrganizationID string
	UserID         string
	// Role is the member's workspace role; it decides what of the glossaries
	// and translation memories the localisation endpoints may read and write.
	Role string
	// ThreadID and ThreadTitle name the Iris thread the request came from, so
	// its AI charges can be added up as one task. Empty outside a thread.
	ThreadID    string
	ThreadTitle string
}

type irisGenerationAPI struct {
	objects  *objectstore.Registry
	provider irisGenerationProvider
	text     irisTextModel
	meter    irisUsageMeter
	credits  irisCreditConfig
	// usageBilling is the flag for the new billing; nil charges the old way.
	usageBilling usageBillingFlag
	// gatewayCosts reads what AI Gateway charged for a job and its published
	// prices; nil without AI_GATEWAY_API_KEY.
	gatewayCosts irisGatewayCosts
	// dictation hears translations spoken in the editor; nil without AI_GATEWAY_API_KEY.
	dictation dictationModel
	// sleep waits between Gateway cost lookups; nil waits on a timer.
	sleep      func(context.Context, time.Duration) error
	pool       dictionaryPool
	membership organizationMembershipLookup
	// voices keeps brand voices on the provider account; nil without
	// ELEVENLABS_API_KEY.
	voices  irisVoiceLibrary
	resolve func(context.Context, AuthClaims, string) (irisOrgScope, error)
	now     func() time.Time
	run     func(func())
	timeout time.Duration
	// queue sends the jobs to the Lambda that runs them. When it is nil, they run in this process.
	queue pipeline.Queue
	// work runs the jobs of this process; nil uses backgroundWork.
	work     *background.Group
	queueMu  sync.Mutex
	inflight sync.Map
}

type irisUploadResponse struct {
	Asset         irisAssetRef      `json:"asset"`
	UploadURL     *string           `json:"uploadUrl"`
	UploadHeaders map[string]string `json:"uploadHeaders"`
}

type irisGenerateBody struct {
	Request        irisGenerateRequest `json:"request"`
	IdempotencyKey string              `json:"idempotencyKey"`
}

func (api *irisGenerationAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	registerAuthenticated(mux, verifier, "POST "+irisGenerationPath+"/uploads", http.HandlerFunc(api.createUpload))
	registerAuthenticated(mux, verifier, "POST "+irisGenerationPath+"/generate", http.HandlerFunc(api.generate))
	registerAuthenticated(mux, verifier, "POST "+irisGenerationPath+"/estimate", http.HandlerFunc(api.estimate))
	registerAuthenticated(mux, verifier, "GET "+irisGenerationPath+"/models", http.HandlerFunc(api.listModels))
	registerAuthenticated(mux, verifier, "GET "+irisGenerationPath+"/jobs/{jobId}", http.HandlerFunc(api.getJob))
	registerAuthenticated(mux, verifier, "POST "+irisGenerationPath+"/jobs/{jobId}/cancel", http.HandlerFunc(api.cancelJob))
	api.registerBrandVoices(mux, verifier)
	api.registerLocalise(mux, verifier)
	api.registerChat(mux, verifier)
}

func (api *irisGenerationAPI) claims(r *http.Request) (AuthClaims, bool) {
	claims, ok := r.Context().Value(authContextKey{}).(AuthClaims)
	return claims, ok && strings.TrimSpace(claims.UserID) != ""
}

func (api *irisGenerationAPI) scope(w http.ResponseWriter, r *http.Request) (irisOrgScope, bool) {
	claims, ok := api.claims(r)
	if !ok {
		writeUnauthorized(w, "Authentication required")
		return irisOrgScope{}, false
	}
	slug := strings.TrimSpace(r.PathValue("organizationSlug"))
	if slug == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_input", "message": "organization slug is required"})
		return irisOrgScope{}, false
	}
	threadID, threadTitle := irisThreadFromRequest(r)
	if api.resolve != nil {
		scope, err := api.resolve(r.Context(), claims, slug)
		if err != nil {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "organization_access_denied", "message": "Organization access denied"})
			return irisOrgScope{}, false
		}
		scope.ThreadID, scope.ThreadTitle = threadID, threadTitle
		return scope, true
	}
	if api.pool == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "service_unavailable", "message": "Organization directory is not configured"})
		return irisOrgScope{}, false
	}
	actor, err := resolveOrganizationActor(r.Context(), api.pool, api.membership, claims, slug)
	if err != nil {
		var access *publicauth.AccessError
		if errors.As(err, &access) {
			writeJSON(w, access.Status, map[string]string{"error": access.Code, "message": access.Message})
			return irisOrgScope{}, false
		}
		logRequestFailure(r, "iris_generation_resolve_workspace_failed", "authorize", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal_error", "message": "Could not resolve the workspace"})
		return irisOrgScope{}, false
	}
	return irisOrgScope{OrganizationID: actor.OrganizationID, UserID: actor.UserID, Role: actor.Role, ThreadID: threadID, ThreadTitle: threadTitle}, true
}

func (api *irisGenerationAPI) autumnEstimate(ctx context.Context, orgID string, estimate irisEstimate) irisEstimate {
	estimate.FeatureID = autumn.AITokens
	estimate.Unit = irisEstimateUnitUSD
	if api.meter == nil {
		return estimate
	}
	features, err := api.meter.Check(ctx, autumn.CheckRequest{CustomerID: orgID, FeatureID: autumn.AIFeatures})
	if err != nil {
		estimate.Allowed = false
		return estimate
	}
	if !features.Allowed {
		estimate.Allowed = false
		return estimate
	}
	credit, err := api.meter.CheckAICredit(ctx, orgID, irisMinAICreditUSD)
	if err != nil || !credit.Allowed {
		estimate.Allowed = false
		return estimate
	}
	if credit.Balance != nil {
		estimate.Remaining = credit.Balance.Remaining
		// Iris compares the price with what remains, which says nothing when the rest is invoiced.
		estimate.Unlimited = credit.Balance.Unlimited || credit.Balance.OverageAllowed
	}
	return estimate
}

// ensureAIAllowed gates iris generate, localise, and chat on Autumn ai_features
// and the USD ai_tokens wallet. Platform Fal and ElevenLabs keys always consume AI credit.
// Org LLM BYOK is not consulted: those credentials do not pay Fal or ElevenLabs.
// AI switched off for the workspace or the project is refused first; projectID is
// empty for work on no project.
func (api *irisGenerationAPI) ensureAIAllowed(ctx context.Context, orgID, projectID string) (int, string, string, bool) {
	if status, code, message, ok := api.ensureAISwitchedOn(ctx, orgID, projectID); !ok {
		return status, code, message, false
	}
	if api.meter == nil {
		return 0, "", "", true
	}
	features, err := api.meter.Check(ctx, autumn.CheckRequest{CustomerID: orgID, FeatureID: autumn.AIFeatures})
	if err != nil {
		return http.StatusServiceUnavailable, "ai_features_check_failed", "Unable to verify AI feature access", false
	}
	if !features.Allowed {
		return http.StatusForbidden, "ai_features_required", "AI features are not included in your current plan.", false
	}
	credit, err := api.meter.CheckAICredit(ctx, orgID, irisMinAICreditUSD)
	if err != nil {
		return http.StatusServiceUnavailable, "ai_features_check_failed", "Unable to verify AI credit", false
	}
	if !credit.Allowed {
		return http.StatusPaymentRequired, "ai_credit_exhausted", "Your workspace has used all of its AI credit. Change your plan on the Billing page, or wait for your AI credit to renew.", false
	}
	return 0, "", "", true
}

// ensureAISwitchedOn refuses when AI is switched off for the workspace, the project's team or the
// project, and when that cannot be read.
func (api *irisGenerationAPI) ensureAISwitchedOn(ctx context.Context, orgID, projectID string) (int, string, string, bool) {
	if api.pool == nil {
		return 0, "", "", true
	}
	disabledBy, err := aipolicy.Read(ctx, api.pool, orgID, projectID)
	if err != nil {
		slog.WarnContext(ctx, "iris_ai_policy_read_failed", "organization_id", orgID, "error", err)
		return http.StatusServiceUnavailable, "ai_features_check_failed", "Unable to verify AI feature access", false
	}
	if disabledBy != aipolicy.On {
		return http.StatusForbidden, aipolicy.CodeDisabled, disabledBy.Message(), false
	}
	return 0, "", "", true
}

func (api *irisGenerationAPI) creditModels() irisCreditConfig {
	cfg := irisCreditConfig{}
	if api != nil {
		cfg = api.credits
	}
	cfg.FalImageModelID = irisFirstNonEmpty(cfg.FalImageModelID, strings.TrimSpace(os.Getenv("AI_CREDIT_FAL_IMAGE_MODEL_ID")), defaultIrisFalImageCreditModel)
	cfg.FalVideoModelID = irisFirstNonEmpty(cfg.FalVideoModelID, strings.TrimSpace(os.Getenv("AI_CREDIT_FAL_VIDEO_MODEL_ID")), defaultIrisFalVideoCreditModel)
	// Fal music (Lyria) is billed per second of returned audio at the
	// ElevenLabs music rate until it has its own custom model.
	cfg.FalAudioModelID = irisFirstNonEmpty(cfg.FalAudioModelID, strings.TrimSpace(os.Getenv("AI_CREDIT_FAL_AUDIO_MODEL_ID")), defaultIrisElevenLabsSecondCreditModel)
	cfg.ElevenLabsSecondModelID = irisFirstNonEmpty(cfg.ElevenLabsSecondModelID, strings.TrimSpace(os.Getenv("AI_CREDIT_ELEVENLABS_SECOND_MODEL_ID")), defaultIrisElevenLabsSecondCreditModel)
	cfg.ElevenLabsMinuteModelID = irisFirstNonEmpty(cfg.ElevenLabsMinuteModelID, strings.TrimSpace(os.Getenv("AI_CREDIT_ELEVENLABS_MINUTE_MODEL_ID")), defaultIrisElevenLabsMinuteCreditModel)
	cfg.USDModelID = irisFirstNonEmpty(cfg.USDModelID, strings.TrimSpace(os.Getenv("AI_CREDIT_USD_MODEL_ID")), defaultIrisUSDCreditModel)
	cfg.ElevenLabsDubbingModelID = irisFirstNonEmpty(cfg.ElevenLabsDubbingModelID, strings.TrimSpace(os.Getenv("AI_CREDIT_ELEVENLABS_DUBBING_MODEL_ID")), defaultIrisElevenLabsDubbingCreditModel)
	return cfg
}

func (api *irisGenerationAPI) trackUsage(ctx context.Context, job irisJobRecord) {
	if api.meter == nil {
		return
	}
	trackCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err := api.meter.Track(trackCtx, autumn.TrackRequest{
		CustomerID:     job.OrgID,
		FeatureID:      autumn.AgentRuns,
		Value:          1,
		IdempotencyKey: "iris-generation:" + job.ID + ":agent_runs",
		Properties:     map[string]any{"job_id": job.ID, "model": job.Model},
	}); err != nil {
		slog.WarnContext(trackCtx, "iris_generation_usage_track_failed", "organization_id", job.OrgID, "job_id", job.ID, "error", err)
	}
	scope := irisOrgScope{OrganizationID: job.OrgID, UserID: job.UserID, ThreadID: job.ThreadID, ThreadTitle: job.ThreadTitle}
	charger := usageCharger{meter: api.meter, pool: api.pool, metered: api.metered(ctx, job.OrgID)}
	if charger.metered && charger.meterJob(ctx, scope, irisJobCharges(job, api.creditModels())) {
		return
	}
	for _, charge := range api.jobCharges(ctx, job) {
		charger.charge(ctx, scope, charge)
	}
}

// metered reports whether the billing service charges the workspace. Read it once for a piece of
// work.
func (api *irisGenerationAPI) metered(ctx context.Context, organizationID string) bool {
	return usageBillingEnabled(ctx, api.usageBilling, organizationID)
}

// meterJob records a job with the usage meter, without waiting for its
// price as the old way does. It returns false, with nothing written, when the
// meter does not take it.
func (c usageCharger) meterJob(ctx context.Context, scope irisOrgScope, charges []irisCharge) bool {
	if len(charges) == 0 || len(charges[0].Records) == 0 {
		return false
	}
	charges[0].MeterOnly = true
	for i, charge := range charges {
		// Once the first is recorded the rest follow one by one.
		if !c.charge(ctx, scope, charge) && i == 0 {
			return false
		}
	}
	return true
}

// jobCharges bills a Gateway job what Gateway charged for it, else the tokens
// its models reported, else what Gateway's published prices say it cost.
// Anything else, and every Fal and ElevenLabs job, is billed on its units.
func (api *irisGenerationAPI) jobCharges(ctx context.Context, job irisJobRecord) []irisCharge {
	model, ok := irisJobModel(job)
	if !ok {
		return nil
	}
	credits := api.creditModels()
	if irisCreditVendor(model) == irisCreditVendorGateway {
		if cost, ok := api.gatewayJobCost(ctx, job); ok {
			return []irisCharge{irisCostCharge(job, model, credits, cost, irisCostSourceGateway)}
		}
		if len(job.TokenUsage) == 0 {
			if cost, ok := api.priceTableCost(ctx, job, model); ok {
				return []irisCharge{irisCostCharge(job, model, credits, cost, irisCostSourcePriceTable)}
			}
		}
	}
	return irisJobCharges(job, credits)
}

// irisCostCharge bills a dollar amount through the $1-per-million custom
// model, recorded in the ledger under the Gateway model that ran.
func irisCostCharge(job irisJobRecord, model irisModelInfo, credits irisCreditConfig, cost float64, source string) irisCharge {
	properties := irisJobProperties(job, model)
	properties["cost_source"] = source
	return irisCharge{
		OperationKey: "iris-generation:" + job.ID + ":ai_tokens",
		Source:       irisGenerationSource(model),
		Track: autumn.TrackTokensRequest{
			ModelID:      credits.USDModelID,
			OutputTokens: irisMicroDollars(cost),
			Properties:   properties,
		},
		LedgerModel: model.GatewayID,
		CostUSD:     cost,
		CostSource:  source,
		Dimensions:  irisJobDimensions(job, model),
		Records:     irisJobRecords(job),
	}
}

// irisJobCharges are a finished job's charges: one per gateway model on the
// tokens it really used when the provider reported them, otherwise one on
// the job's units (images, seconds or minutes) at the model's unit price.
func irisJobCharges(job irisJobRecord, credits irisCreditConfig) []irisCharge {
	model, ok := irisJobModel(job)
	if !ok {
		return nil
	}
	source := irisGenerationSource(model)
	records := irisJobRecords(job)
	if len(job.TokenUsage) > 0 {
		charges := make([]irisCharge, 0, len(job.TokenUsage))
		for i, usage := range job.TokenUsage {
			charges = append(charges, irisCharge{
				OperationKey: fmt.Sprintf("iris-generation:%s:ai_tokens:%d", job.ID, i),
				Source:       source,
				Track: autumn.TrackTokensRequest{
					ModelID:      usage.Model,
					InputTokens:  usage.InputTokens,
					OutputTokens: usage.OutputTokens,
					Properties:   irisJobProperties(job, model),
				},
				Dimensions: irisJobDimensions(job, model),
			})
		}
		// A job billed on tokens has a record for each. A media job has one.
		for i, record := range records {
			charge := &charges[min(i, len(charges)-1)]
			charge.Records = append(charge.Records, record)
		}
		return charges
	}
	tokens, ok := irisSyntheticCredit(job, credits)
	if !ok {
		return nil
	}
	return []irisCharge{{
		OperationKey: "iris-generation:" + job.ID + ":ai_tokens",
		Source:       source,
		Track:        tokens,
		Units:        true,
		Dimensions:   irisJobDimensions(job, model),
		Records:      records,
	}}
}

// irisGenerationSource is the ledger source of a generation: images and
// videos are counted as such in Reports, everything else as a call.
func irisGenerationSource(model irisModelInfo) string {
	switch model.Kind {
	case irisKindVideo:
		return irisSourceVideo
	case irisKindImage:
		return irisSourceImage
	default:
		return irisSourceGeneration
	}
}

func irisJobProperties(job irisJobRecord, model irisModelInfo) map[string]any {
	return map[string]any{
		"job_id": job.ID,
		"model":  job.Model,
		"kind":   string(model.Kind),
		"vendor": irisCreditVendor(model),
	}
}

func irisJobDimensions(job irisJobRecord, model irisModelInfo) map[string]any {
	return map[string]any{
		"iris_job_id": job.ID,
		"iris_model":  job.Model,
		"kind":        string(model.Kind),
		"vendor":      irisCreditVendor(model),
	}
}

func irisCreditVendor(model irisModelInfo) string {
	switch model.Provider {
	case irisProviderFal:
		return irisCreditVendorFal
	case irisProviderElevenLabs:
		return irisCreditVendorElevenLabs
	default:
		return irisCreditVendorGateway
	}
}

func irisFalVideoModel(model irisModelInfo) bool {
	if model.Provider != irisProviderFal {
		return false
	}
	return model.Kind == irisKindVideo || model.ID == "bytedance-upscaler" || model.ID == "sync-lipsync-2"
}

func irisGatewayAudioMinuteModel(model irisModelInfo) bool {
	if model.Provider != irisProviderGateway {
		return false
	}
	if model.Kind == irisKindVoice {
		return true
	}
	switch model.ID {
	case "universal-3.5-pro", "fish-audio-transcribe-1", "listen":
		return true
	default:
		return false
	}
}

// irisJobModel is the job's catalog model, with the Gateway model that served
// it when that was the fallback, so the job is billed and priced on it.
func irisJobModel(job irisJobRecord) (irisModelInfo, bool) {
	model, ok := irisModelByID(job.Model)
	if ok && strings.TrimSpace(job.ServedModel) != "" {
		model.GatewayID = strings.TrimSpace(job.ServedModel)
	}
	return model, ok
}

func irisSyntheticCredit(job irisJobRecord, credits irisCreditConfig) (autumn.TrackTokensRequest, bool) {
	model, ok := irisJobModel(job)
	if !ok {
		return autumn.TrackTokensRequest{}, false
	}
	req := autumn.TrackTokensRequest{
		CustomerID: job.OrgID,
		FeatureID:  autumn.AITokens,
		Properties: irisJobProperties(job, model),
	}
	switch {
	case irisFalVideoModel(model):
		req.ModelID = credits.FalVideoModelID
		req.OutputTokens = irisDurationSeconds(job)
	case model.Provider == irisProviderFal && model.Kind == irisKindAudio:
		req.ModelID = credits.FalAudioModelID
		req.OutputTokens = irisOutputAudioSeconds(job)
	case model.Provider == irisProviderFal:
		req.ModelID = credits.FalImageModelID
		req.OutputTokens = irisImageCount(job)
	case model.Provider == irisProviderElevenLabs && model.Kind == irisKindAudio:
		req.ModelID = credits.ElevenLabsSecondModelID
		req.OutputTokens = irisDurationSeconds(job)
	case model.ID == "elevenlabs-dubbing":
		req.ModelID = credits.ElevenLabsDubbingModelID
		req.OutputTokens = irisInputMinutes(job)
	case model.ID == "elevenlabs-lipsync":
		req.ModelID = credits.ElevenLabsMinuteModelID
		req.OutputTokens = irisOutputMinutes(job)
	case model.Provider == irisProviderElevenLabs:
		req.ModelID = credits.ElevenLabsMinuteModelID
		req.OutputTokens = irisInputMinutes(job)
	default:
		req.ModelID = strings.TrimSpace(model.GatewayID)
		switch {
		case model.Kind == irisKindVideo:
			req.OutputTokens = irisDurationSeconds(job)
		case irisGatewayAudioMinuteModel(model):
			req.OutputTokens = irisInputMinutes(job)
		default:
			req.OutputTokens = irisImageCount(job)
		}
	}
	if req.ModelID == "" || req.OutputTokens < 1 {
		return autumn.TrackTokensRequest{}, false
	}
	return req, true
}

func irisImageCount(job irisJobRecord) int {
	n := len(job.Assets)
	if n < 1 {
		n = job.Request.count()
	}
	if n < 1 {
		return 1
	}
	return n
}

// irisOutputAudioSeconds is the length of the audio a job returned, rounded
// up to whole seconds. A file that couldn't be measured falls back to the
// requested duration.
func irisOutputAudioSeconds(job irisJobRecord) int {
	var total float64
	for _, asset := range job.Assets {
		total += asset.DurationSeconds
	}
	if total <= 0 {
		slog.Warn("iris_generation_audio_duration_unknown", "job_id", job.ID, "model", job.Model)
		return irisDurationSeconds(job)
	}
	return int(math.Ceil(total))
}

func irisDurationSeconds(job irisJobRecord) int {
	duration := job.Request.duration()
	if duration <= 0 {
		duration = 6
	}
	n := int(math.Round(duration))
	if n < 1 {
		return 1
	}
	return n
}

// irisOutputMinutes is the length of the media a job returned, rounded up to
// whole minutes, as the provider reported it. Without a reported length it
// falls back to the requested duration.
func irisOutputMinutes(job irisJobRecord) int {
	var total float64
	for _, asset := range job.Assets {
		total += asset.DurationSeconds
	}
	if total <= 0 {
		slog.Warn("iris_generation_output_duration_unknown", "job_id", job.ID, "model", job.Model)
		return irisInputMinutes(job)
	}
	return int(math.Ceil(total / 60))
}

func irisInputMinutes(job irisJobRecord) int {
	duration := job.Request.duration()
	if duration <= 0 {
		return 1
	}
	minutes := int(math.Ceil(duration / 60))
	if minutes < 1 {
		return 1
	}
	return minutes
}

func irisCleanupContext(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.WithoutCancel(ctx), irisCleanupTimeout)
}

func (api *irisGenerationAPI) clock() time.Time {
	if api != nil && api.now != nil {
		return api.now()
	}
	return time.Now().UTC()
}

func (api *irisGenerationAPI) jobTimeout() time.Duration {
	if api != nil && api.timeout > 0 {
		return api.timeout
	}
	return irisProviderTimeout
}

func (api *irisGenerationAPI) start(ctx context.Context, fn func(ctx context.Context)) {
	if api != nil && api.run != nil {
		api.run(func() { fn(context.WithoutCancel(ctx)) })
		return
	}
	work := backgroundWork
	if api != nil && api.work != nil {
		work = api.work
	}
	work.Go(ctx, background.Task{Name: "iris_generation", Timeout: api.jobTimeout()}, fn)
}

func (api *irisGenerationAPI) createUpload(w http.ResponseWriter, r *http.Request) {
	scope, ok := api.scope(w, r)
	if !ok {
		return
	}
	var body struct {
		SHA256      string `json:"sha256"`
		ContentType string `json:"contentType"`
		Size        int64  `json:"size"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_input", "message": "Invalid upload request"})
		return
	}
	sha := strings.ToLower(strings.TrimSpace(body.SHA256))
	contentType := strings.TrimSpace(body.ContentType)
	if !isSHA256(sha) || contentType == "" || body.Size < 1 || body.Size > irisMaxUploadBytes {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_input", "message": "sha256, contentType, and a size between 1 and 64MiB are required"})
		return
	}
	asset := irisAssetRef{Kind: "asset", ID: sha}
	if _, err := api.statUpload(r.Context(), scope.OrganizationID, sha); err == nil {
		writeJSON(w, http.StatusOK, irisUploadResponse{Asset: asset})
		return
	} else if !errors.Is(err, objectstore.ErrNotFound) && !errors.Is(err, objectstore.ErrUnknownLocation) {
		if err.Error() == "object_storage_not_configured" {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "object_storage_not_configured", "message": "S3 object storage is not configured"})
			return
		}
	}
	signer, _, err := api.presigner(r.Context())
	if err != nil {
		logRequestFailure(r, "iris_generation_presign_failed", "upload", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "object_storage_not_configured", "message": "S3 object storage is not configured"})
		return
	}
	signed, err := signer.PresignUpload(r.Context(), objectstore.Upload{
		Key:           irisUploadKey(scope.OrganizationID, sha),
		ContentType:   contentType,
		ContentLength: body.Size,
		IfAbsent:      true,
	}, irisUploadTTL)
	if err != nil {
		logRequestFailure(r, "iris_generation_presign_failed", "upload", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal_error", "message": "Could not sign the upload"})
		return
	}
	url := signed.URL
	writeJSON(w, http.StatusOK, irisUploadResponse{
		Asset:         asset,
		UploadURL:     &url,
		UploadHeaders: headerMap(signed.Headers),
	})
}

func (api *irisGenerationAPI) listModels(w http.ResponseWriter, r *http.Request) {
	if _, ok := api.scope(w, r); !ok {
		return
	}
	writeJSON(w, http.StatusOK, irisPublicModels())
}

func (api *irisGenerationAPI) estimate(w http.ResponseWriter, r *http.Request) {
	scope, ok := api.scope(w, r)
	if !ok {
		return
	}
	req, err := decodeIrisRequest(r)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_input", "message": err.Error()})
		return
	}
	estimate, _, err := estimateIrisRequest(req)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_input", "message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, api.autumnEstimate(r.Context(), scope.OrganizationID, estimate))
}

func (api *irisGenerationAPI) generate(w http.ResponseWriter, r *http.Request) {
	scope, ok := api.scope(w, r)
	if !ok {
		return
	}
	var body irisGenerateBody
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_input", "message": "Invalid generate request"})
		return
	}
	if strings.TrimSpace(body.IdempotencyKey) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_input", "message": "idempotencyKey is required"})
		return
	}
	estimate, model, err := estimateIrisRequest(body.Request)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_input", "message": err.Error()})
		return
	}
	voices, err := api.resolveBrandVoices(r.Context(), scope.OrganizationID, model, body.Request)
	if err != nil {
		var voiceErr *irisVoiceError
		if errors.As(err, &voiceErr) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_input", "message": voiceErr.Error()})
			return
		}
		logRequestFailure(r, "iris_generation_brand_voices_failed", "generate", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "service_unavailable", "message": "Could not check the workspace's voices"})
		return
	}
	parent, err := api.resolveParentImageJob(r.Context(), scope.OrganizationID, body.Request)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_input", "message": err.Error()})
		return
	}
	if status, code, message, ok := api.ensureAIAllowed(r.Context(), scope.OrganizationID, ""); !ok {
		writeJSON(w, status, map[string]string{"error": code, "message": message})
		return
	}
	jobID, existing, err := api.reserveJobID(r.Context(), scope.OrganizationID, body.IdempotencyKey)
	if err != nil {
		logRequestFailure(r, "iris_generation_idempotency_failed", "generate", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "object_storage_not_configured", "message": "S3 object storage is not configured"})
		return
	}
	if existing != nil {
		if api.queue == nil {
			api.resumeIfNeeded(r.Context(), *existing)
		} else if existing.Status == "queued" {
			// The first request may have stopped before it queued the job.
			if err := api.enqueueAndStart(r.Context(), *existing); err != nil {
				logRequestFailure(r, "iris_generation_enqueue_failed", "generate", err)
				writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "object_storage_not_configured", "message": "S3 object storage is not configured"})
				return
			}
		}
		writeJSON(w, http.StatusOK, *existing)
		return
	}
	now := api.clock()
	job := irisJobRecord{
		ID:          jobID,
		Model:       model.ID,
		Request:     body.Request,
		Status:      "queued",
		Credits:     0,
		ETASeconds:  estimate.ETASeconds,
		Assets:      []irisJobAsset{},
		CreatedAt:   now.Format(time.RFC3339),
		UserID:      scope.UserID,
		OrgID:       scope.OrganizationID,
		Voices:      voices,
		ThreadID:    scope.ThreadID,
		ThreadTitle: scope.ThreadTitle,
	}
	if parent != nil {
		job.ParentJobID = parent.ID
		job.ParentOutputKey = parent.OutputKeys[0]
		job.EditHistory = irisNextEditHistory(*parent)
	}
	api.attachGlossaryAudio(r.Context(), scope, &job)
	remaining := estimate.ETASeconds
	job.ETARemainingSeconds = &remaining
	if err := api.saveJob(r.Context(), job); err != nil {
		logRequestFailure(r, "iris_generation_save_failed", "generate", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "object_storage_not_configured", "message": "S3 object storage is not configured"})
		return
	}
	if err := api.enqueueAndStart(r.Context(), job); err != nil {
		logRequestFailure(r, "iris_generation_enqueue_failed", "generate", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "object_storage_not_configured", "message": "S3 object storage is not configured"})
		return
	}
	writeJSON(w, http.StatusOK, job)
}

func (api *irisGenerationAPI) getJob(w http.ResponseWriter, r *http.Request) {
	scope, ok := api.scope(w, r)
	if !ok {
		return
	}
	jobID := strings.TrimSpace(r.PathValue("jobId"))
	job, err := api.loadJob(r.Context(), scope.OrganizationID, jobID)
	if err != nil {
		if !errors.Is(err, objectstore.ErrNotFound) {
			logRequestFailure(r, "iris_generation_load_job_failed", "load", err)
		}
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "job_not_found", "message": "Job not found"})
		return
	}
	if api.queue == nil {
		api.resumeIfNeeded(r.Context(), job)
	}
	writeJSON(w, http.StatusOK, job)
}

func (api *irisGenerationAPI) cancelJob(w http.ResponseWriter, r *http.Request) {
	scope, ok := api.scope(w, r)
	if !ok {
		return
	}
	jobID := strings.TrimSpace(r.PathValue("jobId"))
	job, err := api.loadJob(r.Context(), scope.OrganizationID, jobID)
	if err != nil {
		if !errors.Is(err, objectstore.ErrNotFound) {
			logRequestFailure(r, "iris_generation_load_job_failed", "load", err)
		}
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "job_not_found", "message": "Job not found"})
		return
	}
	if job.Status == "queued" || job.Status == "running" {
		if err := api.requestCancel(r.Context(), job.OrgID, job.ID); err != nil {
			logRequestFailure(r, "iris_generation_cancel_failed", "cancel", err)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal_error", "message": "Could not cancel the job"})
			return
		}
		now := api.clock().Format(time.RFC3339)
		job.Status = "canceled"
		job.CompletedAt = &now
		job.Error = &irisJobError{Code: "CANCELED", Message: "The generation was canceled."}
		job.ETARemainingSeconds = nil
		if err := api.saveJob(r.Context(), job); err != nil {
			logRequestFailure(r, "iris_generation_cancel_failed", "cancel", err)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal_error", "message": "Could not cancel the job"})
			return
		}
		_ = api.dequeuePending(r.Context(), job.ID)
	}
	writeJSON(w, http.StatusOK, job)
}

func (api *irisGenerationAPI) lookupIdempotency(ctx context.Context, orgID, key string) (string, error) {
	var stored struct {
		JobID string `json:"jobId"`
	}
	if err := api.getJSON(ctx, irisIdempotencyKey(orgID, key), &stored); err != nil {
		return "", err
	}
	return stored.JobID, nil
}

func (api *irisGenerationAPI) reserveJobID(ctx context.Context, orgID, idempotencyKey string) (string, *irisJobRecord, error) {
	if jobID, err := api.lookupIdempotency(ctx, orgID, idempotencyKey); err == nil && jobID != "" {
		job, loadErr := api.loadJob(ctx, orgID, jobID)
		if loadErr == nil {
			return jobID, &job, nil
		}
		return jobID, nil, nil
	}
	jobID := "job_" + uuid.NewString()
	err := api.putJSONIfAbsent(ctx, irisIdempotencyKey(orgID, idempotencyKey), map[string]string{"jobId": jobID})
	if err == nil {
		return jobID, nil, nil
	}
	if !errors.Is(err, objectstore.ErrAlreadyExists) {
		return "", nil, err
	}
	jobID, err = api.lookupIdempotency(ctx, orgID, idempotencyKey)
	if err != nil || jobID == "" {
		return "", nil, err
	}
	job, loadErr := api.loadJob(ctx, orgID, jobID)
	if loadErr == nil {
		return jobID, &job, nil
	}
	return jobID, nil, nil
}

func (api *irisGenerationAPI) resumeIfNeeded(ctx context.Context, job irisJobRecord) {
	if job.Status != "queued" && !api.isStaleRunning(job) {
		return
	}
	api.start(ctx, func(ctx context.Context) { _ = api.runJob(ctx, job.OrgID, job.ID) })
}

func (api *irisGenerationAPI) isStaleRunning(job irisJobRecord) bool {
	if job.Status != "running" || job.StartedAt == nil {
		return false
	}
	started, err := time.Parse(time.RFC3339, *job.StartedAt)
	if err != nil {
		return true
	}
	return api.clock().Sub(started) > irisProviderTimeout
}

func (api *irisGenerationAPI) claimJob(jobID string) bool {
	_, loaded := api.inflight.LoadOrStore(jobID, struct{}{})
	return !loaded
}

func (api *irisGenerationAPI) releaseJob(jobID string) {
	api.inflight.Delete(jobID)
}

// irisRun is how a try to run a job ended.
type irisRun struct {
	// Status is the job's status after the try, or empty when there was nothing to run. Reason
	// says why then, and Code why a job failed.
	Status string
	Reason string
	Code   string
	// Err is a failure of our own that leaves the job as it was. Trying again soon can help.
	Err error
}

const (
	irisRunElsewhere = "running_elsewhere"
	irisRunEnded     = "already_ended"
	irisRunNoJob     = "no_job"

	irisCodeExhausted = "attempts_exhausted"
	irisCodePanicked  = "panicked"
)

func (api *irisGenerationAPI) runJob(ctx context.Context, orgID, jobID string) (run irisRun) {
	if !api.claimJob(jobID) {
		return irisRun{Reason: irisRunElsewhere}
	}
	defer api.releaseJob(jobID)
	ctx, cancel := context.WithTimeout(ctx, api.jobTimeout())
	defer cancel()
	ctx, lease, err := api.acquireRunLease(ctx, jobID)
	if errors.Is(err, objectstore.ErrAlreadyExists) {
		return irisRun{Reason: irisRunElsewhere}
	}
	if err != nil {
		return irisRun{Err: err}
	}
	defer lease.release()
	job := irisJobRecord{ID: jobID, OrgID: orgID}
	defer func() {
		recovered := recover()
		if recovered == nil {
			return
		}
		background.LogPanic(ctx, "iris_generation", recovered, "job_id", job.ID)
		// A job left pending would be generated, and paid for, again after each restart.
		run = irisRun{Status: job.Status, Code: irisCodePanicked}
		if job.Status != "succeeded" && !lease.isLost() {
			run = api.recordFailure(ctx, job, "INTERNAL", "Something went wrong while generating")
			run.Code = irisCodePanicked
		}
	}()
	// The job may have moved on since the caller read it: another instance can have finished it.
	loaded, err := api.loadJob(ctx, orgID, jobID)
	if errors.Is(err, objectstore.ErrNotFound) {
		slog.WarnContext(ctx, "iris_generation_job_missing", "job_id", jobID)
		return irisRun{Reason: irisRunNoJob}
	}
	if err != nil {
		slog.ErrorContext(ctx, "iris_generation_load_failed", "job_id", jobID, "error", err)
		return irisRun{Err: err}
	}
	job = loaded
	if job.Status == "canceled" || job.Status == "succeeded" || job.Status == "failed" || api.cancelRequested(ctx, job.OrgID, job.ID) {
		_ = api.dequeuePending(ctx, job.ID)
		return irisRun{Reason: irisRunEnded}
	}
	if job.Attempts >= irisMaxAttempts {
		slog.ErrorContext(ctx, "iris_generation_attempts_exhausted", "job_id", job.ID, "attempts", job.Attempts)
		run = api.recordFailure(ctx, job, "INTERNAL", "The generation was interrupted too many times. Try again.")
		run.Code = irisCodeExhausted
		return run
	}
	job.Attempts++
	if job.Attempts > 1 {
		slog.InfoContext(ctx, "iris_generation_resumed", "job_id", job.ID, "attempt", job.Attempts, "has_provider_job", job.ProviderJob != nil)
	}
	started := api.clock().Format(time.RFC3339)
	job.Status = "running"
	job.StartedAt = &started
	phase := "generating"
	job.Phase = &phase
	progress := 0.2
	job.Progress = &progress
	if err := api.saveJob(ctx, job); err != nil {
		slog.Error("iris_generation_mark_running_failed", "job_id", job.ID, "error", err)
		return irisRun{Err: err}
	}
	if api.provider == nil {
		return api.failJob(ctx, job, "PROVIDER_ERROR", "Generation provider is not configured (set AI_GATEWAY_API_KEY, OPENAI_API_KEY, ELEVENLABS_API_KEY, or FAL_KEY)")
	}
	// The switch can go off while the job waits, or before a restarted service picks it up again.
	if _, _, message, ok := api.ensureAISwitchedOn(ctx, job.OrgID, ""); !ok {
		return api.failJob(ctx, job, "AI_DISABLED", message)
	}
	model, ok := irisModelByID(job.Model)
	if !ok {
		return api.failJob(ctx, job, "INVALID_INPUT", "Unknown model")
	}
	inputs, err := api.loadInputs(ctx, job)
	if err != nil {
		return api.failJob(ctx, job, "INVALID_INPUT", err.Error())
	}
	prompt := job.Request.prompt()
	aspect := job.Request.stringField("aspectRatio")
	consistent := irisImageConsistencyModel(model)
	matchSize := consistent && job.Request.matchSize()
	var matchW, matchH int
	if consistent {
		prompt = irisComposeImagePrompt(prompt, job.Request.imageLabels(), job.Request.palette(), job.EditHistory)
	}
	if matchSize {
		// Check the first image before the paid generation, not after it.
		if matchW, matchH, err = irisMatchSizeTarget(inputs); err != nil {
			return api.failJob(ctx, job, "INVALID_INPUT", err.Error())
		}
		if aspect == "" {
			aspect = irisNearestAspect(matchW, matchH)
		}
	}
	providerRequest := irisProviderRequest{
		Model:          model,
		Prompt:         prompt,
		Voice:          irisProviderVoice(job.Voices, job.Request.voice()),
		Duration:       job.Request.duration(),
		AspectRatio:    aspect,
		Resolution:     job.Request.stringField("resolution"),
		Count:          job.Request.count(),
		Language:       job.Request.languageCode(),
		Inputs:         inputs,
		Fields:         job.Request,
		Pronunciations: job.Pronunciations,
		Keyterms:       job.Keyterms,
		Voices:         job.Voices,
		Resume:         job.ProviderJob,
		Started: func(started irisProviderJob) {
			job.ProviderJob = &started
			api.saveProviderJob(ctx, job)
		},
	}
	outputs, err := api.provider.Generate(ctx, providerRequest)
	if err != nil {
		return api.failJob(ctx, job, "PROVIDER_ERROR", err.Error())
	}
	// The generation is paid for, so a shutdown or the job's timeout no longer stops it from
	// being stored. Losing the lease does: another instance has the job then.
	saveCtx, cancelSave := context.WithTimeout(context.WithoutCancel(ctx), irisSaveTimeout)
	defer cancelSave()
	// Measured before matchSize changes the outputs.
	job.MeterRecords = irisGenerationRecords(providerRequest, outputs)
	if matchSize {
		if outputs, err = irisMatchOutputsToSize(outputs, matchW, matchH); err != nil {
			return api.failJob(ctx, job, "PROVIDER_ERROR", err.Error())
		}
	}
	if len(outputs) > 0 && outputs[0].ServedModel != "" {
		job.ServedModel = outputs[0].ServedModel
		job.FellBack = outputs[0].FellBack
	}
	if api.cancelRequested(saveCtx, job.OrgID, job.ID) {
		_ = api.dequeuePending(saveCtx, job.ID)
		return irisRun{Status: "canceled"}
	}
	if !lease.confirm(saveCtx) {
		return irisRun{Reason: irisRunElsewhere}
	}
	assets := make([]irisJobAsset, 0, len(outputs))
	keys := make([]string, 0, len(outputs))
	for _, output := range outputs {
		key := irisOutputKey(job.OrgID, job.ID, output.Filename)
		if err := api.putBytes(saveCtx, key, output.ContentType, output.Bytes); err != nil {
			return api.failJob(ctx, job, "INTERNAL", "Could not store the generated file")
		}
		keys = append(keys, key)
		asset := irisJobAsset{
			Filename:        output.Filename,
			ContentType:     output.ContentType,
			Size:            len(output.Bytes),
			DurationSeconds: output.DurationSeconds,
			Key:             key,
		}
		if asset.DurationSeconds <= 0 && strings.HasPrefix(output.ContentType, "audio/") {
			if seconds, ok := irisAudioDurationSeconds(output.Bytes); ok {
				asset.DurationSeconds = seconds
			}
		}
		assets = append(assets, asset)
		job.TokenUsage = append(job.TokenUsage, output.Usage...)
		job.GatewayGenerations = append(job.GatewayGenerations, output.GenerationIDs...)
	}
	completed := api.clock().Format(time.RFC3339)
	job.Status = "succeeded"
	job.Assets = assets
	job.OutputKeys = keys
	job.CompletedAt = &completed
	job.Error = nil
	job.Phase = nil
	done := 1.0
	job.Progress = &done
	job.ETARemainingSeconds = nil
	if !lease.confirm(saveCtx) {
		return irisRun{Reason: irisRunElsewhere}
	}
	if err := api.commitJob(saveCtx, job); err != nil {
		slog.Error("iris_generation_complete_failed", "job_id", job.ID, "error", err)
		return irisRun{Err: err}
	}
	usageCtx, cancelUsage := context.WithTimeout(context.WithoutCancel(ctx), irisSaveTimeout)
	defer cancelUsage()
	api.trackUsage(usageCtx, job)
	return irisRun{Status: job.Status}
}

// failJob ends a job that could not be generated. One that a shutdown cut off goes back to the
// queue instead, for another instance to pick up, and one whose lease was lost is left to the
// instance that has it now.
func (api *irisGenerationAPI) failJob(ctx context.Context, job irisJobRecord, code, message string) irisRun {
	switch cause := context.Cause(ctx); {
	case errors.Is(cause, errIrisLeaseLost):
		return irisRun{Reason: irisRunElsewhere}
	case errors.Is(cause, background.ErrInterrupted):
		slog.InfoContext(ctx, "iris_generation_interrupted", "job_id", job.ID, "attempt", job.Attempts, "has_provider_job", job.ProviderJob != nil)
		api.requeueJob(ctx, job)
		return irisRun{Status: "queued"}
	default:
		return api.recordFailure(ctx, job, code, message)
	}
}

// saveProviderJob stores the vendor's job as soon as it exists, also during a shutdown: without
// it, the next instance would pay for the generation again.
func (api *irisGenerationAPI) saveProviderJob(ctx context.Context, job irisJobRecord) {
	if errors.Is(context.Cause(ctx), errIrisLeaseLost) {
		return
	}
	cleanupCtx, cancel := irisCleanupContext(ctx)
	defer cancel()
	if _, err := api.saveUnlessCanceled(cleanupCtx, job); err != nil {
		slog.ErrorContext(cleanupCtx, "iris_generation_save_provider_job_failed", "job_id", job.ID, "error", err)
	}
}

// requeueJob makes a job look to clients as if it never ran. It is still in the pending list.
func (api *irisGenerationAPI) requeueJob(ctx context.Context, job irisJobRecord) {
	cleanupCtx, cancel := irisCleanupContext(ctx)
	defer cancel()
	job.Status = "queued"
	job.StartedAt = nil
	job.Phase = nil
	job.Progress = nil
	if _, err := api.saveUnlessCanceled(cleanupCtx, job); err != nil {
		slog.Error("iris_generation_requeue_failed", "job_id", job.ID, "error", err)
	}
}

func (api *irisGenerationAPI) recordFailure(ctx context.Context, job irisJobRecord, code, message string) irisRun {
	cleanupCtx, cancel := irisCleanupContext(ctx)
	defer cancel()
	if api.cancelRequested(cleanupCtx, job.OrgID, job.ID) {
		_ = api.dequeuePending(cleanupCtx, job.ID)
		return irisRun{Status: "canceled"}
	}
	completed := api.clock().Format(time.RFC3339)
	job.Status = "failed"
	job.CompletedAt = &completed
	job.Error = &irisJobError{Code: code, Message: message}
	job.ETARemainingSeconds = nil
	if err := api.commitJob(cleanupCtx, job); err != nil {
		slog.Error("iris_generation_fail_failed", "job_id", job.ID, "error", err)
		return irisRun{Err: err}
	}
	return irisRun{Status: job.Status, Code: code}
}

func (api *irisGenerationAPI) commitJob(ctx context.Context, job irisJobRecord) error {
	saved, err := api.saveUnlessCanceled(ctx, job)
	if err != nil || !saved {
		return err
	}
	return api.dequeuePending(ctx, job.ID)
}

// saveUnlessCanceled saves a job, and reports false when the member canceled it, also while it
// was being saved.
func (api *irisGenerationAPI) saveUnlessCanceled(ctx context.Context, job irisJobRecord) (bool, error) {
	if api.cancelRequested(ctx, job.OrgID, job.ID) {
		_ = api.dequeuePending(ctx, job.ID)
		return false, nil
	}
	if err := api.saveJob(ctx, job); err != nil {
		return false, err
	}
	if api.cancelRequested(ctx, job.OrgID, job.ID) {
		return false, api.restoreCanceled(ctx, job)
	}
	return true, nil
}

func (api *irisGenerationAPI) restoreCanceled(ctx context.Context, job irisJobRecord) error {
	now := api.clock().Format(time.RFC3339)
	job.Status = "canceled"
	job.CompletedAt = &now
	job.Error = &irisJobError{Code: "CANCELED", Message: "The generation was canceled."}
	job.ETARemainingSeconds = nil
	job.Phase = nil
	if err := api.saveJob(ctx, job); err != nil {
		return err
	}
	return api.dequeuePending(ctx, job.ID)
}

func (api *irisGenerationAPI) loadInputs(ctx context.Context, job irisJobRecord) ([]irisProviderInput, error) {
	var inputs []irisProviderInput
	add := func(role string, ref irisAssetRef, ok bool) error {
		if !ok {
			return nil
		}
		data, contentType, err := api.readRef(ctx, job.OrgID, ref)
		if err != nil {
			return err
		}
		inputs = append(inputs, irisProviderInput{Role: role, Bytes: data, ContentType: contentType})
		return nil
	}
	// Decide reads only the images checkDecideImageSizes capped, so a job
	// queued with other asset fields cannot read past that cap.
	if job.Model == "decide" {
		if err := api.checkDecideImageSizes(ctx, job); err != nil {
			return nil, err
		}
		for _, ref := range job.Request.decideImageRefs() {
			if err := add("image", ref, true); err != nil {
				return nil, err
			}
		}
		return inputs, nil
	}
	addField := func(role, field string) error {
		ref, ok := job.Request.asset(field)
		return add(role, ref, ok)
	}
	// A continued edit's starting image is Image 1, before any references.
	if job.ParentOutputKey != "" {
		data, contentType, err := api.getBytes(ctx, job.ParentOutputKey)
		if err != nil {
			return nil, fmtError("the parent job's image is no longer available")
		}
		inputs = append(inputs, irisProviderInput{Role: "image", Bytes: data, ContentType: contentType})
	}
	if err := addField("image", "image"); err != nil {
		return nil, err
	}
	if err := addField("mask", "mask"); err != nil {
		return nil, err
	}
	if err := addField("video", "video"); err != nil {
		return nil, err
	}
	if err := addField("audio", "audio"); err != nil {
		return nil, err
	}
	if err := addField("media", "media"); err != nil {
		return nil, err
	}
	if err := addField("start", "startFrame"); err != nil {
		return nil, err
	}
	if err := addField("end", "endFrame"); err != nil {
		return nil, err
	}
	for _, ref := range job.Request.assets("images") {
		if err := add("image", ref, true); err != nil {
			return nil, err
		}
	}
	return inputs, nil
}

func (api *irisGenerationAPI) readRef(ctx context.Context, orgID string, ref irisAssetRef) ([]byte, string, error) {
	if ref.Kind != "asset" || !isSHA256(ref.ID) {
		return nil, "", fmtError("unsupported asset ref")
	}
	return api.getBytes(ctx, irisUploadKey(orgID, ref.ID))
}

// refSize is the stored size of an uploaded asset, without reading it.
func (api *irisGenerationAPI) refSize(ctx context.Context, orgID string, ref irisAssetRef) (int64, error) {
	if ref.Kind != "asset" || !isSHA256(ref.ID) {
		return 0, fmtError("unsupported asset ref")
	}
	reg, err := api.registry()
	if err != nil {
		return 0, err
	}
	store, err := reg.Resolve(reg.DefaultLocationID())
	if err != nil {
		return 0, err
	}
	info, err := store.Stat(ctx, irisUploadKey(orgID, ref.ID))
	if err != nil {
		return 0, err
	}
	return info.Size, nil
}

func decodeIrisRequest(r *http.Request) (irisGenerateRequest, error) {
	var req irisGenerateRequest
	if err := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 2<<20)).Decode(&req); err != nil {
		return nil, errors.New("invalid generate request")
	}
	if req.modelID() == "" {
		return nil, errors.New("model is required")
	}
	return req, nil
}

func fmtError(message string) error {
	return errors.New(message)
}
