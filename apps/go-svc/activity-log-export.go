package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/activityexport"
	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
)

const (
	// activityLogExportFeatureID is a plan that has exports of the activity log.
	activityLogExportFeatureID = "activity_log_export"
	// activityLogDownloadTTL is how long one download link works. The file itself stays for a week.
	activityLogDownloadTTL   = 10 * time.Minute
	maxActivityLogExportBody = 4 << 10
)

func activityLogExportAllowed(client *autumn.Client) func(context.Context, string) (bool, error) {
	return func(ctx context.Context, organizationID string) (bool, error) {
		answer, err := client.Check(ctx, autumn.CheckRequest{CustomerID: organizationID, FeatureID: activityLogExportFeatureID})
		if autumn.IsNotFound(err) {
			return false, nil
		}
		return answer.Allowed, err
	}
}

type activityLogExportView struct {
	ID     string `json:"id"`
	Status string `json:"status"`
	From   string `json:"from"`
	To     string `json:"to"`
	// CreatedByName is empty when the person's account is gone.
	CreatedByName string    `json:"createdByName"`
	CreatedAt     time.Time `json:"createdAt"`
	// ExpiresAt is when the file is deleted. Null until there is one.
	ExpiresAt *time.Time `json:"expiresAt"`
	Filename  *string    `json:"filename"`
	Rows      *int       `json:"rows"`
	Bytes     *int64     `json:"bytes"`
	// Error is what went wrong, in words for the person.
	Error *string `json:"error"`
}

func viewActivityLogExport(export activityexport.Export) activityLogExportView {
	view := activityLogExportView{
		ID: export.ID, Status: export.Status, CreatedByName: export.CreatedByName, CreatedAt: export.CreatedAt,
		From: export.Range.From.Format(time.RFC3339), To: export.Range.To.Format(time.RFC3339),
	}
	if export.File != nil && export.CompletedAt != nil {
		view.ExpiresAt = new(export.CompletedAt.Add(activityexport.KeepFor))
		view.Filename, view.Rows, view.Bytes = &export.File.Filename, &export.File.Rows, &export.File.Bytes
	}
	if export.Failure != nil {
		view.Error = &export.Failure.Message
	}
	return view
}

type activityLogExportHandler func(r *http.Request, actor activityLogActor) (any, int, error)

// exportRoute lets only the workspace's admins in.
func (api *activityLogAPI) exportRoute(handle activityLogExportHandler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if api.pool == nil {
			writeActivityLogError(w, r, "availability", activityLogFailure(503, "activity_log_unavailable", "Activity log is unavailable"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), activityLogRequestTimeout)
		defer cancel()
		r = r.WithContext(ctx)
		claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
		if !ok {
			writeActivityLogError(w, r, "auth", activityLogFailure(401, "unauthorized", "Unauthorized"))
			return
		}
		actor, err := api.actor(ctx, claims, r.PathValue("organizationSlug"))
		if err != nil {
			writeActivityLogError(w, r, "resolve_actor", err)
			return
		}
		if !authz.HasCapability(actor.role, "activity_logs:export") {
			writeActivityLogError(w, r, "capability", activityLogFailure(403, "activity_logs_export_forbidden", "Only workspace admins can export the activity log"))
			return
		}
		value, status, err := handle(r, actor)
		if err != nil {
			writeActivityLogError(w, r, "export", err)
			return
		}
		activityLogJSON(ctx, w, status, value)
	})
}

// listExports also answers a workspace whose plan has no exports, so that one that had them can still
// download its files. available says whether it can make a new one.
func (api *activityLogAPI) listExports(r *http.Request, actor activityLogActor) (any, int, error) {
	exports, err := activityexport.List(r.Context(), api.pool, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	views := make([]activityLogExportView, 0, len(exports))
	for _, export := range exports {
		views = append(views, viewActivityLogExport(export))
	}
	available, err := api.canExport(r.Context(), actor.organizationID)
	if err != nil {
		// The files are still there to download. A new export says that the plan can't be read.
		slog.WarnContext(r.Context(), "activity_log_export_plan_unreadable", "organization_id", actor.organizationID, "error", err)
		available = true
	}
	return map[string]any{"available": available, "exports": views}, http.StatusOK, nil
}

func (api *activityLogAPI) canExport(ctx context.Context, organizationID string) (bool, error) {
	if api.exportAllowed == nil {
		return false, nil
	}
	return api.exportAllowed(ctx, organizationID)
}

func (api *activityLogAPI) startExport(r *http.Request, actor activityLogActor) (any, int, error) {
	var body activityexport.Range
	if err := json.NewDecoder(http.MaxBytesReader(nil, r.Body, maxActivityLogExportBody)).Decode(&body); err != nil ||
		body.From.IsZero() || !body.To.After(body.From) {
		return nil, 0, activityLogFailure(400, "invalid_activity_log_export", "Send from and to as dates with a time, with from before to")
	}
	allowed, err := api.canExport(r.Context(), actor.organizationID)
	if err != nil {
		slog.WarnContext(r.Context(), "activity_log_export_plan_unreadable", "organization_id", actor.organizationID, "error", err)
		return nil, 0, activityLogFailure(503, "activity_log_export_unavailable", "We can't check your plan right now. Try again in a few minutes.")
	}
	if !allowed {
		return nil, 0, activityLogFailure(402, "activity_log_export_not_in_plan", "Your plan doesn't include exports of the activity log")
	}
	if api.operations == nil || api.objects == nil {
		return nil, 0, activityLogFailure(503, "activity_log_export_unavailable", "Exports of the activity log are unavailable")
	}
	// A file holds what the page shows, and no more.
	window := api.history.window(r.Context(), actor.organizationID)
	if window.hides(body.To) {
		return nil, 0, activityLogFailure(400, "activity_log_export_too_old", "These dates are older than the activity that your plan shows")
	}
	if window.hides(body.From) {
		body.From = window.since.In(body.From.Location())
	}
	operation, err := activityexport.Start(r.Context(), api.pool, api.operations, activityexport.Request{
		OrganizationID: actor.organizationID, UserID: actor.userID, Range: body,
	})
	if errors.Is(err, activityexport.ErrRunning) {
		return nil, 0, activityLogFailure(409, "activity_log_export_running", "The workspace is already making an export. Wait until it is ready.")
	}
	if err != nil {
		return nil, 0, err
	}
	export, err := activityexport.Get(r.Context(), api.pool, actor.organizationID, operation.ID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"export": viewActivityLogExport(export)}, http.StatusAccepted, nil
}

func (api *activityLogAPI) downloadExport(r *http.Request, actor activityLogActor) (any, int, error) {
	export, err := activityexport.Get(r.Context(), api.pool, actor.organizationID, r.PathValue("exportId"))
	if errors.Is(err, operations.ErrNotFound) {
		return nil, 0, activityLogFailure(404, "activity_log_export_not_found", "This export doesn't exist or its file was deleted")
	}
	if err != nil {
		return nil, 0, err
	}
	if export.File == nil || export.File.Key == "" {
		return nil, 0, activityLogFailure(409, "activity_log_export_not_ready", "The file of this export isn't ready")
	}
	if api.objects == nil {
		return nil, 0, activityLogFailure(503, "activity_log_export_unavailable", "Exports of the activity log are unavailable")
	}
	signer, err := api.objects.Presigner(export.File.Location)
	if err != nil {
		return nil, 0, err
	}
	signed, err := signer.PresignDownload(r.Context(), export.File.Key, activityLogDownloadTTL)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"url": signed.URL, "filename": export.File.Filename, "expiresAt": signed.ExpiresAt}, http.StatusOK, nil
}
