package main

import (
	"context"
	"errors"

	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
)

type organizationMembershipLookup = publicauth.MembershipLookup

func mapOrganizationAccessError(err error, fail func(status int, code, message string) error) error {
	if access, ok := errors.AsType[*publicauth.AccessError](err); ok {
		return fail(access.Status, access.Code, access.Message)
	}
	return err
}

func mapOrganizationAccessCode(err error, fail func(status int, code string) error) error {
	if access, ok := errors.AsType[*publicauth.AccessError](err); ok {
		return fail(access.Status, access.Code)
	}
	return err
}

// resolveOrganizationActor refuses a vendor (a person in a vendor team), so a route is closed to
// one unless its handler resolves the actor with resolveOrganizationActorAllowingVendorIf.
func resolveOrganizationActor(
	ctx context.Context,
	db dictionaryDB,
	lookup organizationMembershipLookup,
	claims AuthClaims,
	slug string,
) (organizationActor, error) {
	actor, _, err := resolveOrganizationActorAllowingVendorIf(ctx, db, lookup, claims, slug, false)
	return actor, err
}

func resolveOrganizationActorByID(
	ctx context.Context,
	db dictionaryDB,
	lookup organizationMembershipLookup,
	localUserID, organizationID string,
) (organizationActor, error) {
	servicelog.Identify(ctx, "organization_id", organizationID)
	actor, err := publicauth.ResolveActorByID(ctx, db, lookup, localUserID, organizationID)
	if err != nil {
		return organizationActor{}, err
	}
	return organizationActor{UserID: actor.UserID, OrganizationID: actor.OrganizationID, Role: actor.Role}, nil
}
