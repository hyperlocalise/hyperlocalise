package main

import (
	"context"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/branchops"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
)

// branchMerge is a request to merge a version branch: onto TargetName, or its parent when nil.
// Strategy settles strings both branches changed: use_branch keeps the merged branch's text,
// use_base keeps the target's. DeleteAfter (default true) removes the merged branch's files and
// strings once merged.
type branchMerge struct {
	TargetName        *string
	Strategy          string
	DeleteAfter       *bool
	PropagateRemovals bool
}

// nativeBranchProject checks the token reaches the native project, then makes sure it has its
// default branch row, as the Content Editor and go-svc do before reading branches.
func (s *postgresStore) nativeBranchProject(ctx context.Context, actor principal, projectID string) (string, error) {
	scope, err := loadProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return "", err
	}
	if err := scope.requireNative(); err != nil {
		return "", err
	}
	if err := nativeproject.EnsureDefaultBranch(ctx, s.pool, actor.OrganizationID, scope.ID, actor.UserID); err != nil {
		return "", fmt.Errorf("ensure default branch: %w", err)
	}
	return scope.ID, nil
}

func (s *postgresStore) listProjectBranches(ctx context.Context, actor principal, projectID string) ([]nativeproject.BranchRecord, error) {
	id, err := s.nativeBranchProject(ctx, actor, projectID)
	if err != nil {
		return nil, err
	}
	branches, err := nativeproject.ListBranches(ctx, s.pool, id)
	if err != nil {
		return nil, fmt.Errorf("list branches: %w", err)
	}
	return branches, nil
}

// getProjectBranch reads one branch by name, active or merged. A merged branch keeps its row, so
// a client can see where and when it was merged.
func (s *postgresStore) getProjectBranch(ctx context.Context, actor principal, projectID, name string) (nativeproject.BranchRecord, error) {
	branches, err := s.listProjectBranches(ctx, actor, projectID)
	if err != nil {
		return nativeproject.BranchRecord{}, err
	}
	// An active branch wins over merged ones that once had the same name.
	var merged *nativeproject.BranchRecord
	for i := range branches {
		if branches[i].Name != name {
			continue
		}
		if branches[i].Status == "active" {
			return branches[i], nil
		}
		if merged == nil {
			merged = &branches[i]
		}
	}
	if merged != nil {
		return *merged, nil
	}
	return nativeproject.BranchRecord{}, &nativeproject.Error{Code: "branch_not_found"}
}

func (s *postgresStore) previewBranchMerge(ctx context.Context, actor principal, projectID, name string, targetName *string) ([]nativeproject.MergeChange, error) {
	id, err := s.nativeBranchProject(ctx, actor, projectID)
	if err != nil {
		return nil, err
	}
	return nativeproject.PreviewMerge(ctx, s.pool, id, name, targetName)
}

// mergeProjectBranch merges in the request. With an idempotency key, a repeated request gets the
// operation that stands for the first one, and no branch.
func (s *postgresStore) mergeProjectBranch(ctx context.Context, actor principal, projectID, name string, merge branchMerge, idempotencyKey string) (nativeproject.BranchRecord, *operations.Operation, error) {
	id, err := s.nativeBranchProject(ctx, actor, projectID)
	if err != nil {
		return nativeproject.BranchRecord{}, nil, err
	}
	request, input := branchMergeRequest(actor, id, name, merge, idempotencyKey)
	branch, removed, earlier, err := branchops.MergeNow(ctx, s.pool, request, input)
	branchops.DeleteScreenshots(ctx, s.objects, removed)
	return branch, earlier, err
}
