package main

import (
	"context"

	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
)

// previewScope checks that the caller may change every language of a native project, as for
// screenshots, and finds the branch.
func (s *postgresStore) previewScope(ctx context.Context, actor principal, projectID, branch string) (visualcapture.Scope, error) {
	scope, err := loadScreenshotWriteScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return visualcapture.Scope{}, err
	}
	if err := scope.requireNative(); err != nil {
		return visualcapture.Scope{}, err
	}
	branchID, err := resolveScreenshotBranch(ctx, s.pool, scope, branch)
	if err != nil {
		return visualcapture.Scope{}, err
	}
	name := nativejob.NormalizeBranchName(branch)
	if name == "" {
		name = nativeproject.DefaultBranchName
	}
	return visualcapture.Scope{
		OrganizationID: actor.OrganizationID, ProjectID: scope.ID, UserID: actor.UserID,
		BranchID: branchID, Branch: name,
	}, nil
}

func (s *postgresStore) storePreview(ctx context.Context, actor principal, projectID, branch string, input visualcapture.PreviewInput) (visualcapture.Preview, error) {
	scope, err := s.previewScope(ctx, actor, projectID, branch)
	if err != nil {
		return visualcapture.Preview{}, err
	}
	return s.visualCaptures().StorePreview(ctx, scope, input)
}

func (s *postgresStore) checkPreviews(ctx context.Context, actor principal, projectID, branch string, captures []visualcapture.DigestCheck) ([]visualcapture.DigestCheckResult, error) {
	scope, err := s.previewScope(ctx, actor, projectID, branch)
	if err != nil {
		return nil, err
	}
	return s.visualCaptures().CheckDigests(ctx, scope, captures)
}

func (s *postgresStore) visualCaptures() visualcapture.Store {
	return visualcapture.Store{Pool: s.pool, Objects: s.objects}
}
