// Package branchops creates, merges and syncs version branches as operations (internal/operations), for
// go-svc and the public API to start and apps/operations-lambda to do.
package branchops

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Types of operations.
const (
	TypeCreate = "branch.create"
	TypeMerge  = "branch.merge"
	TypeSync   = "branch.sync"
)

// deleteTimeout limits the removal of images when the work itself has no limit.
const deleteTimeout = time.Minute

// Actor is who started an operation. The activity log names them.
type Actor struct {
	UserID string `json:"userId"`
	// CredentialID and CredentialKind (api_key or agent) are set for a token acting for the person.
	CredentialID   string `json:"credentialId,omitempty"`
	CredentialKind string `json:"credentialKind,omitempty"`
}

// Request is what every start needs. The caller has checked that the actor manages the project.
type Request struct {
	OrganizationID string
	ProjectID      string
	Actor          Actor
	IdempotencyKey string
}

// Create describes a new branch.
type Create struct {
	Name           string  `json:"name"`
	Title          *string `json:"title,omitempty"`
	BaseBranchName *string `json:"baseBranchName,omitempty"`
	Clone          *bool   `json:"clone,omitempty"`
}

// Merge describes a merge of the branch SourceName.
type Merge struct {
	SourceName        string  `json:"sourceName"`
	TargetName        *string `json:"targetName,omitempty"`
	Strategy          string  `json:"strategy"`
	DeleteAfter       *bool   `json:"deleteAfter,omitempty"`
	PropagateRemovals bool    `json:"propagateRemovals,omitempty"`
}

// Sync describes a sync of the branch Name from its parent.
type Sync struct {
	Name     string `json:"name"`
	Strategy string `json:"strategy"`
}

type params[T any] struct {
	Actor    Actor    `json:"actor"`
	Input    T        `json:"input"`
	Accepted accepted `json:"accepted"`
}

// accepted has the IDs of the branches that the request named. By the time the work starts, another
// branch may have the name, and it must not be merged in place of the one the person saw.
type accepted struct {
	// SourceID is the branch merged, or the parent of the one synced. It is empty for a new branch.
	SourceID string `json:"sourceId,omitempty"`
	// TargetID is the branch merged into or synced, or the one a new branch starts from.
	TargetID string `json:"targetId"`
}

// Result is the result of every type: the new branch, or the branch merged into or synced.
type Result struct {
	Branch BranchRef `json:"branch"`
}

// BranchRef names a branch. It has no counts, because they change after the operation.
type BranchRef struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func (r Request) createInput(input Create) nativeproject.CreateBranchInput {
	return nativeproject.CreateBranchInput{
		OrganizationID: r.OrganizationID, ProjectID: r.ProjectID, CreatedByUserID: r.Actor.UserID,
		Name: input.Name, Title: input.Title, BaseBranchName: input.BaseBranchName, Clone: input.Clone,
	}
}

func (r Request) mergeInput(input Merge) nativeproject.MergeBranchInput {
	return nativeproject.MergeBranchInput{
		ProjectID: r.ProjectID, ActorUserID: r.Actor.UserID,
		SourceName: input.SourceName, TargetName: input.TargetName, Strategy: input.Strategy,
		DeleteAfter: input.DeleteAfter, PropagateRemovals: input.PropagateRemovals,
	}
}

func (r Request) syncInput(input Sync) nativeproject.SyncBranchInput {
	return nativeproject.SyncBranchInput{ProjectID: r.ProjectID, Name: input.Name, Strategy: input.Strategy}
}

// StartCreate starts making a branch. A request that cannot work is refused at once, with the
// errors of nativeproject.CreateBranch. replayed is set when the idempotency key was used before.
func StartCreate(ctx context.Context, db operations.DB, queue operations.Publisher, request Request, input Create) (operation operations.Operation, replayed bool, err error) {
	return start(ctx, db, queue, request, TypeCreate, input, func() (accepted, error) {
		base, err := nativeproject.CheckCreateBranch(ctx, db, request.createInput(input))
		return accepted{TargetID: base}, err
	})
}

// StartMerge starts merging a branch, as StartCreate starts making one.
func StartMerge(ctx context.Context, db operations.DB, queue operations.Publisher, request Request, input Merge) (operation operations.Operation, replayed bool, err error) {
	return start(ctx, db, queue, request, TypeMerge, input, func() (accepted, error) {
		source, target, err := nativeproject.CheckMergeBranch(ctx, db, request.mergeInput(input))
		return accepted{SourceID: source, TargetID: target}, err
	})
}

// StartSync starts syncing a branch from its parent, as StartCreate starts making one.
func StartSync(ctx context.Context, db operations.DB, queue operations.Publisher, request Request, input Sync) (operation operations.Operation, replayed bool, err error) {
	return start(ctx, db, queue, request, TypeSync, input, func() (accepted, error) {
		branch, parent, err := nativeproject.CheckSyncBranch(ctx, db, request.syncInput(input))
		return accepted{SourceID: parent, TargetID: branch}, err
	})
}

// CreateNow makes a branch in the request, for a service that cannot start operations. With an
// idempotency key it is done once: a repeated request gets the operation that stands for the first
// one, and no branch.
func CreateNow(ctx context.Context, pool nativeproject.Pool, request Request, input Create) (nativeproject.BranchRecord, *operations.Operation, error) {
	var branch nativeproject.BranchRecord
	earlier, err := once(ctx, pool, request, TypeCreate, input, func(record nativeproject.BranchHook) error {
		create := request.createInput(input)
		create.BeforeCommit = record
		var err error
		branch, err = nativeproject.CreateBranch(ctx, pool, create)
		return err
	})
	return branch, earlier, err
}

// MergeNow merges a branch in the request, as CreateNow makes one. The caller deletes the removed
// images, also when there is an error.
func MergeNow(ctx context.Context, pool nativeproject.Pool, request Request, input Merge) (branch nativeproject.BranchRecord, removed []nativeproject.ScreenshotObject, earlier *operations.Operation, err error) {
	earlier, err = once(ctx, pool, request, TypeMerge, input, func(record nativeproject.BranchHook) error {
		merge := request.mergeInput(input)
		merge.BeforeCommit = record
		var err error
		branch, removed, err = nativeproject.MergeBranch(ctx, pool, merge)
		return err
	})
	return branch, removed, earlier, err
}

// SyncNow syncs a branch in the request, as CreateNow makes one.
func SyncNow(ctx context.Context, pool nativeproject.Pool, request Request, input Sync) (nativeproject.BranchRecord, *operations.Operation, error) {
	var branch nativeproject.BranchRecord
	earlier, err := once(ctx, pool, request, TypeSync, input, func(record nativeproject.BranchHook) error {
		sync := request.syncInput(input)
		sync.BeforeCommit = record
		var err error
		branch, err = nativeproject.SyncBranch(ctx, pool, sync)
		return err
	})
	return branch, earlier, err
}

// once does the work unless an earlier request with the same idempotency key did, and returns that
// one's operation if so. do must run record in the transaction that makes the change.
func once[T any](ctx context.Context, db operations.DB, request Request, operationType string, input T, do func(record nativeproject.BranchHook) error) (*operations.Operation, error) {
	if request.IdempotencyKey == "" {
		return nil, do(nil)
	}
	recording, err := startInput(request, operationType, input)
	if err != nil {
		return nil, err
	}
	earlier, err := operations.FindRepeated(ctx, db, recording)
	if err == nil {
		return &earlier, nil
	}
	if !errors.Is(err, operations.ErrNotFound) {
		return nil, err
	}
	recording.Params = params[T]{Actor: request.Actor, Input: input}
	err = do(func(ctx context.Context, tx pgx.Tx, branchID, name string) error {
		return operations.Record(ctx, tx, recording, Result{Branch: BranchRef{ID: branchID, Name: name}})
	})
	if err == nil {
		return nil, nil
	}
	// The first request may have ended while this one ran, which is then refused: the name is taken,
	// or the branch is merged.
	if earlier, findErr := operations.FindRepeated(ctx, db, recording); findErr == nil {
		return &earlier, nil
	}
	return nil, err
}

func startInput(request Request, operationType string, input any) (operations.StartInput, error) {
	body, err := json.Marshal([]any{operationType, request.ProjectID, input})
	if err != nil {
		return operations.StartInput{}, fmt.Errorf("marshal branch request: %w", err)
	}
	hash := sha256.Sum256(body)
	return operations.StartInput{
		OrganizationID: request.OrganizationID, ProjectID: request.ProjectID, Type: operationType,
		CreatedByUserID: request.Actor.UserID,
		IdempotencyKey:  request.IdempotencyKey, RequestHash: hex.EncodeToString(hash[:]),
	}, nil
}

func start[T any](ctx context.Context, db operations.DB, queue operations.Publisher, request Request, operationType string, input T, check func() (accepted, error)) (operations.Operation, bool, error) {
	starting, err := startInput(request, operationType, input)
	if err != nil {
		return operations.Operation{}, false, err
	}
	earlier, err := operations.FindRepeated(ctx, db, starting)
	if !errors.Is(err, operations.ErrNotFound) {
		return earlier, err == nil, err
	}
	branches, err := check()
	if err != nil {
		return operations.Operation{}, false, err
	}
	starting.Params = params[T]{Actor: request.Actor, Input: input, Accepted: branches}
	return operations.Start(ctx, db, queue, starting)
}

// Handlers does all types. objects may be nil; the images a merge replaces are then left behind.
func Handlers(pool *pgxpool.Pool, objects *objectstore.Registry) map[string]operations.Handler {
	return map[string]operations.Handler{
		TypeCreate: func(ctx context.Context, run *operations.Run) error {
			request, input, branches, err := read[Create](run)
			if err != nil {
				return err
			}
			create := request.createInput(input)
			create.BaseBranchID = branches.TargetID
			create.BeforeCommit = finish(run, request.Actor, "project_branch_created", input.Name, nil)
			_, err = nativeproject.CreateBranch(ctx, pool, create)
			return failure(err)
		},
		TypeMerge: func(ctx context.Context, run *operations.Run) error {
			request, input, branches, err := read[Merge](run)
			if err != nil {
				return err
			}
			var extra map[string]any
			if input.TargetName != nil && strings.TrimSpace(*input.TargetName) != "" {
				extra = map[string]any{"targetBranchName": nativeproject.NormalizeBranchName(*input.TargetName)}
			}
			merge := request.mergeInput(input)
			merge.SourceID, merge.TargetID = branches.SourceID, branches.TargetID
			merge.BeforeCommit = finish(run, request.Actor, "project_branch_merged", input.SourceName, extra)
			_, removed, err := nativeproject.MergeBranch(ctx, pool, merge)
			DeleteScreenshots(ctx, objects, removed)
			return failure(err)
		},
		TypeSync: func(ctx context.Context, run *operations.Run) error {
			request, input, branches, err := read[Sync](run)
			if err != nil {
				return err
			}
			sync := request.syncInput(input)
			sync.ParentID, sync.BranchID = branches.SourceID, branches.TargetID
			sync.BeforeCommit = finish(run, request.Actor, "project_branch_synced", input.Name, nil)
			_, err = nativeproject.SyncBranch(ctx, pool, sync)
			return failure(err)
		},
	}
}

func read[T any](run *operations.Run) (Request, T, accepted, error) {
	var saved params[T]
	if err := json.Unmarshal(run.Params, &saved); err != nil {
		return Request{}, saved.Input, accepted{}, fmt.Errorf("read operation params: %w", err)
	}
	return Request{OrganizationID: run.OrganizationID, ProjectID: run.ProjectID, Actor: saved.Actor}, saved.Input, saved.Accepted, nil
}

// finish saves the operation's result and the activity event with the branch change.
func finish(run *operations.Run, actor Actor, eventType, branchName string, extra map[string]any) nativeproject.BranchHook {
	return func(ctx context.Context, tx pgx.Tx, branchID, name string) error {
		if err := insertActivity(ctx, tx, run, actor, eventType, branchName, extra); err != nil {
			return err
		}
		return run.Succeed(ctx, tx, Result{Branch: BranchRef{ID: branchID, Name: name}})
	}
}

func insertActivity(ctx context.Context, tx pgx.Tx, run *operations.Run, actor Actor, eventType, branchName string, extra map[string]any) error {
	fields := map[string]any{"branchName": nativeproject.NormalizeBranchName(branchName), "projectId": run.ProjectID}
	maps.Copy(fields, extra)
	payload, err := json.Marshal(fields)
	if err != nil {
		return fmt.Errorf("marshal branch activity: %w", err)
	}
	event := activitylog.Event{
		ActorKind: "user", CreatedAt: time.Now().UTC().Format(time.RFC3339Nano), EventType: eventType,
		ID: uuid.NewString(), OrganizationID: run.OrganizationID, Payload: payload,
		TargetID: run.ProjectID, TargetKind: "project",
	}
	if actor.UserID != "" {
		event.ActorUserID = &actor.UserID
	}
	if actor.CredentialID != "" {
		event.ActorKind, event.ActorCredentialID = actor.CredentialKind, &actor.CredentialID
	}
	message := activitylog.Message{Event: event, MessageType: activitylog.MessageType, SchemaVersion: activitylog.SchemaVersion}
	if err := activitylog.ValidateMessage(message); err != nil {
		return fmt.Errorf("validate branch activity: %w", err)
	}
	if err := activitylog.NewStore(tx).Insert(ctx, event); err != nil {
		return fmt.Errorf("record branch activity: %w", err)
	}
	return nil
}

// failure turns a refusal into the operation's failure. Other errors are tried again.
func failure(err error) error {
	code, refused := nativeproject.AsError(err)
	if !refused {
		return err
	}
	return &operations.Failure{
		Code: code, Message: nativeproject.BranchErrorMessage(code), Retryable: code == "branch_busy",
	}
}

// DeleteScreenshots removes images no screenshot points at any more. A failure leaves an orphaned
// object behind, which is logged and does not fail the branch change.
//
// The change is saved by now and nothing else remembers the images, so they are removed also when ctx
// is cancelled. That happens to an operation as soon as its next beat finds that it has ended.
func DeleteScreenshots(ctx context.Context, objects *objectstore.Registry, screenshots []nativeproject.ScreenshotObject) {
	if objects == nil || len(screenshots) == 0 {
		return
	}
	deadline, ok := ctx.Deadline()
	if !ok {
		deadline = time.Now().Add(deleteTimeout)
	}
	ctx, cancel := context.WithDeadline(context.WithoutCancel(ctx), deadline)
	defer cancel()
	for _, object := range screenshots {
		store, err := objects.Resolve(object.Location)
		if err == nil {
			err = store.Delete(ctx, object.Key)
		}
		if err != nil {
			slog.WarnContext(ctx, "visual_context_object_delete_failed", "object_location", object.Location, "error", err)
		}
	}
}
