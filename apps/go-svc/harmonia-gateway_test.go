package main

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

// harmoniaScope is the sync scope of one of the fixture's files in a locale.
func (f taskFixture) harmoniaScope(t *testing.T, sourcePath, locale string) *harmoniav1.Scope {
	t.Helper()
	var fileID string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
        select id::text from repository_source_files where project_id = $1 and source_path = $2`,
		f.scope.ProjectID, sourcePath).Scan(&fileID))
	return &harmoniav1.Scope{
		OrganizationId: f.scope.OrganizationID,
		ProjectId:      f.scope.ProjectID,
		Branch:         "main",
		FileId:         fileID,
		Locale:         locale,
	}
}

func (f taskFixture) harmoniaAuthorize(t *testing.T, role string, scope *harmoniav1.Scope) error {
	t.Helper()
	seeded := role
	if role == vendorRole {
		seeded = "reviewer"
	}
	authorizer := harmoniaservice.Authorizer{Pool: f.scope.Pool, Membership: f.scope.Membership(seeded)}
	identity := harmoniagateway.Identity{UserID: f.scope.UserID, Credential: AuthClaims{UserID: f.scope.WorkOSUserID}}
	return authorizer.Authorize(t.Context(), identity, scope)
}

func TestHarmoniaAuthorizerVendorGetsOnlyTheirTask(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	task := f.mustTask(t, taskSeed{step: "edit"})

	require.NoError(t, f.harmoniaAuthorize(t, vendorRole, f.harmoniaScope(t, f.path, "fr")))
	require.ErrorIs(t, f.harmoniaAuthorize(t, vendorRole, f.harmoniaScope(t, f.path, "de")), harmoniagateway.ErrPermissionDenied,
		"another language")
	require.ErrorIs(t, f.harmoniaAuthorize(t, vendorRole, f.harmoniaScope(t, f.otherPath, "fr")), harmoniagateway.ErrPermissionDenied,
		"another file")

	otherBranch := f.harmoniaScope(t, f.path, "fr")
	otherBranch.Branch = "feature"
	require.ErrorIs(t, f.harmoniaAuthorize(t, vendorRole, otherBranch), harmoniagateway.ErrNotFound)

	// A team they were left in opens nothing more.
	f.scope.MustTeam(t, "default", "Default", "member")
	require.ErrorIs(t, f.harmoniaAuthorize(t, vendorRole, f.harmoniaScope(t, f.otherPath, "fr")), harmoniagateway.ErrPermissionDenied)

	// Reassigning the task is what the gateway's re-check sees.
	other := f.mustOtherMember(t)
	_, err := f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = $2 where id = $1`, task, other)
	require.NoError(t, err)
	require.ErrorIs(t, f.harmoniaAuthorize(t, vendorRole, f.harmoniaScope(t, f.path, "fr")), harmoniagateway.ErrPermissionDenied)
}

func TestHarmoniaAuthorizerTeamAndGrants(t *testing.T) {
	t.Run("the project's team reads every file and language", func(t *testing.T) {
		f := newTaskFixture(t, "translator")
		require.ErrorIs(t, f.harmoniaAuthorize(t, "translator", f.harmoniaScope(t, f.path, "fr")), harmoniagateway.ErrPermissionDenied)
		f.scope.MustTeam(t, "default", "Default", "member")
		require.NoError(t, f.harmoniaAuthorize(t, "translator", f.harmoniaScope(t, f.otherPath, "de")))
	})

	t.Run("an admin reads the whole workspace", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		require.NoError(t, f.harmoniaAuthorize(t, "admin", f.harmoniaScope(t, f.path, "ja")))
	})

	t.Run("a grant reads its languages, and a task still opens its own", func(t *testing.T) {
		f := newTaskFixture(t, "translator")
		f.mustGrant(t, "translator", []string{"fr"})
		require.NoError(t, f.harmoniaAuthorize(t, "translator", f.harmoniaScope(t, f.otherPath, "fr")))
		require.ErrorIs(t, f.harmoniaAuthorize(t, "translator", f.harmoniaScope(t, f.path, "de")), harmoniagateway.ErrPermissionDenied)
		f.mustTask(t, taskSeed{step: "edit", locales: `["de"]`})
		require.NoError(t, f.harmoniaAuthorize(t, "translator", f.harmoniaScope(t, f.path, "de")))
	})

	t.Run("a scope in another workspace or of a missing file", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		elsewhere := newTaskFixture(t, "admin")
		require.ErrorIs(t, f.harmoniaAuthorize(t, "admin", elsewhere.harmoniaScope(t, elsewhere.path, "fr")), harmoniagateway.ErrPermissionDenied)
		missing := f.harmoniaScope(t, f.path, "fr")
		missing.FileId = "not-a-uuid"
		require.ErrorIs(t, f.harmoniaAuthorize(t, "admin", missing), harmoniagateway.ErrNotFound)
	})

	t.Run("a removed member", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		scope := f.harmoniaScope(t, f.path, "fr")
		require.NoError(t, f.harmoniaAuthorize(t, "admin", scope))
		_, err := f.scope.Pool.Exec(t.Context(), `delete from organization_memberships where organization_id = $1 and user_id = $2`,
			f.scope.OrganizationID, f.scope.UserID)
		require.NoError(t, err)
		require.ErrorIs(t, f.harmoniaAuthorize(t, "admin", scope), harmoniagateway.ErrPermissionDenied)
	})
}

func TestHarmoniaAuthenticatorMapsLocalUser(t *testing.T) {
	f := newTaskFixture(t, "admin")
	expires := time.Now().Add(5 * time.Minute)
	authenticator := harmoniaservice.Authenticator{
		Verifier: harmoniaStubVerifier{claims: AuthClaims{UserID: f.scope.WorkOSUserID, SessionID: "session", ExpiresAt: expires}},
		DB:       f.scope.Pool,
	}
	identity, err := authenticator.Authenticate(t.Context(), "token")
	require.NoError(t, err)
	require.Equal(t, f.scope.UserID, identity.UserID)
	require.Equal(t, expires, identity.ExpiresAt)

	authenticator.Verifier = harmoniaStubVerifier{err: newAuthError("invalid_access_token", "invalid access token")}
	_, err = authenticator.Authenticate(t.Context(), "token")
	require.ErrorIs(t, err, harmoniagateway.ErrUnauthenticated)

	authenticator.Verifier = harmoniaStubVerifier{claims: AuthClaims{UserID: "user_unknown", ExpiresAt: expires}}
	_, err = authenticator.Authenticate(t.Context(), "token")
	require.ErrorIs(t, err, harmoniagateway.ErrUnauthenticated)
}

type harmoniaStubVerifier struct {
	claims AuthClaims
	err    error
}

func (s harmoniaStubVerifier) Verify(context.Context, string) (SessionResult, error) {
	return SessionResult{}, errors.New("not used")
}

func (s harmoniaStubVerifier) VerifyAccessToken(context.Context, string) (AuthClaims, error) {
	return s.claims, s.err
}

func TestHarmoniaStoreSnapshotAndChanges(t *testing.T) {
	f := newTaskFixture(t, "admin")
	ctx := t.Context()
	store := harmoniaservice.Store{Pool: f.scope.Pool}
	scope := f.harmoniaScope(t, f.path, "fr")

	var translationID, otherTranslation, commentID, lockID string
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
        values ($1, $2, $3, 'fr', 'Bonjour', 'approved', 'manual', 'memory') returning id::text`,
		f.scope.OrganizationID, f.scope.ProjectID, f.keyID).Scan(&translationID))
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
        values ($1, $2, $3, 'fr', 'Au revoir', 'draft', 'manual', 'human') returning id::text`,
		f.scope.OrganizationID, f.scope.ProjectID, f.otherKey).Scan(&otherTranslation))
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `
        insert into project_translation_comments (organization_id, project_id, translation_key_id, target_locale, text, mentioned_user_ids)
        values ($1, $2, $3, 'fr', 'Check this', $4::jsonb) returning id::text`,
		f.scope.OrganizationID, f.scope.ProjectID, f.keyID, `["`+f.scope.UserID+`"]`).Scan(&commentID))
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `
        insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id, locked_by_user_id)
        values ($1, $2, 'fr', $3, $4) returning id::text`,
		f.scope.OrganizationID, f.scope.ProjectID, f.keyID, f.scope.UserID).Scan(&lockID))

	var records []*harmoniav1.Record
	frames := 0
	cursor, err := store.Snapshot(ctx, scope, 2, func(page []*harmoniav1.Record) error {
		frames++
		records = append(records, page...)
		return nil
	})
	require.NoError(t, err)
	require.NotEmpty(t, cursor)
	require.Equal(t, 2, frames)
	require.Len(t, records, 4, "the file's key, its translation, comment and lock; not the other file's")
	require.Equal(t, f.keyID, records[0].GetKey().GetId())
	require.Equal(t, scope.GetFileId(), records[0].GetKey().GetFileId())
	translation := records[1].GetTranslation()
	require.Equal(t, "Bonjour", translation.GetText())
	require.Equal(t, harmoniav1.TranslationStatus_TRANSLATION_STATUS_APPROVED, translation.GetStatus())
	require.Equal(t, harmoniav1.TranslationOrigin_TRANSLATION_ORIGIN_MEMORY, translation.GetOrigin())
	require.Equal(t, []string{f.scope.UserID}, records[2].GetComment().GetMentionedUserIds())
	require.False(t, translation.GetSourceOutdated())
	require.Empty(t, records[2].GetComment().GetAuthorName())
	require.False(t, records[2].GetComment().GetLinkedToQuery())
	require.Equal(t, f.keyID, records[3].GetSegmentLock().GetKeyId())

	_, err = f.scope.Pool.Exec(ctx, `update project_translations set text = 'Salut' where id = $1`, translationID)
	require.NoError(t, err)
	var version int64
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `select version from project_translations where id = $1`, translationID).Scan(&version))

	changes, err := store.Changes(ctx, scope, []harmoniafeed.Change{
		{Kind: harmoniafeed.KindTranslation, EntityID: translationID, KeyID: f.keyID, Locale: "fr", Version: version - 1},
		{
			Kind: harmoniafeed.KindTranslation, EntityID: translationID, KeyID: f.keyID, Locale: "fr", Version: version,
			OperationID: "mutation-1", Actor: &harmoniafeed.Actor{Kind: "user", UserID: f.scope.UserID},
		},
		{Kind: harmoniafeed.KindTranslation, EntityID: otherTranslation, KeyID: f.otherKey, Locale: "fr", Version: 1},
		{Kind: harmoniafeed.KindTranslation, EntityID: "00000000-0000-0000-0000-000000000001", KeyID: f.otherKey, Locale: "fr", Deleted: true},
		{Kind: harmoniafeed.KindTranslation, EntityID: "00000000-0000-0000-0000-000000000002", KeyID: "00000000-0000-0000-0000-000000000003", Locale: "fr", Deleted: true},
		{Kind: harmoniafeed.KindTranslationComment, EntityID: commentID, KeyID: f.keyID, Locale: "fr", Deleted: true},
	})
	require.NoError(t, err)
	require.Len(t, changes, 3)
	require.Equal(t, "Salut", changes[0].GetUpsert().GetTranslation().GetText(), "only the version the change wrote")
	require.Equal(t, "mutation-1", changes[0].GetMutationId())
	require.Equal(t, harmoniav1.ActorKind_ACTOR_KIND_USER, changes[0].GetAttribution().GetKind())
	require.Equal(t, "00000000-0000-0000-0000-000000000002", changes[1].GetTombstone().GetId(),
		"a tombstone whose key is gone may be the scope's; one on another file's live key is not")
	require.Equal(t, harmoniav1.EntityKind_ENTITY_KIND_COMMENT, changes[2].GetTombstone().GetKind())
}

func TestHarmoniaStoreSendsEditorFields(t *testing.T) {
	f := newTaskFixture(t, "admin")
	ctx := t.Context()
	store := harmoniaservice.Store{Pool: f.scope.Pool}

	_, err := f.scope.Pool.Exec(ctx, `update project_translation_keys set design_url = 'https://design.example/1' where id = $1`, f.keyID)
	require.NoError(t, err)
	_, err = f.scope.Pool.Exec(ctx, `
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin, source_outdated)
        values ($1, $2, $3, 'fr', 'Bonjour', 'needs_review', 'manual', 'human', true)`,
		f.scope.OrganizationID, f.scope.ProjectID, f.keyID)
	require.NoError(t, err)
	comment := func() *harmoniav1.Comment {
		var found *harmoniav1.Comment
		_, err := store.Snapshot(ctx, f.harmoniaScope(t, f.path, "fr"), 100, func(page []*harmoniav1.Record) error {
			for _, record := range page {
				if key := record.GetKey(); key != nil {
					require.Equal(t, "https://design.example/1", key.GetDesignUrl())
				}
				if translation := record.GetTranslation(); translation != nil {
					require.True(t, translation.GetSourceOutdated())
				}
				if record.GetComment() != nil {
					found = record.GetComment()
				}
			}
			return nil
		})
		require.NoError(t, err)
		require.NotNil(t, found)
		return found
	}

	_, err = f.scope.Pool.Exec(ctx, `
        insert into project_translation_comments (organization_id, project_id, translation_key_id, target_locale, type, status, text, author_user_id)
        values ($1, $2, $3, 'fr', 'issue', 'unresolved', 'Check this', $4)`,
		f.scope.OrganizationID, f.scope.ProjectID, f.keyID, f.scope.UserID)
	require.NoError(t, err)
	_, err = f.scope.Pool.Exec(ctx, `update users set first_name = null, last_name = null where id = $1`, f.scope.UserID)
	require.NoError(t, err)
	require.Empty(t, comment().GetAuthorName(), "an email address never stands in for a name")

	_, err = f.scope.Pool.Exec(ctx, `update users set first_name = 'Ada', last_name = 'Lovelace' where id = $1`, f.scope.UserID)
	require.NoError(t, err)
	require.Equal(t, "Ada Lovelace", comment().GetAuthorName())
	require.Equal(t, "unresolved", comment().GetStatus())
}

func TestHarmoniaPeople(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "reviewer", WithProject: true})
	_, err := scope.Pool.Exec(t.Context(), `
        update users set first_name = 'Ada', last_name = 'Lovelace' where id = $1`, scope.UserID)
	require.NoError(t, err)
	people := harmoniaservice.People{DB: scope.Pool}

	person, err := people.Person(t.Context(), scope.UserID, scope.OrganizationID)
	require.NoError(t, err)
	require.Equal(t, harmoniagateway.Person{Name: "Ada Lovelace"}, person)

	team := mustVendorTeam(t, scope, scope.UserID)
	person, err = people.Person(t.Context(), scope.UserID, scope.OrganizationID)
	require.NoError(t, err)
	require.Equal(t, team, person.VendorTeamID)

	// Someone with no name is not shown by their email address.
	_, err = scope.Pool.Exec(t.Context(), `
        update users set first_name = null, last_name = null where id = $1`, scope.UserID)
	require.NoError(t, err)
	person, err = people.Person(t.Context(), scope.UserID, scope.OrganizationID)
	require.NoError(t, err)
	require.Empty(t, person.Name)
}

// What a client needs to draw the file's list without the REST API.
func TestHarmoniaStoreSendsListFields(t *testing.T) {
	f := newTaskFixture(t, "admin")
	ctx := t.Context()
	store := harmoniaservice.Store{Pool: f.scope.Pool}
	key := func(locale string) *harmoniav1.Key {
		var found *harmoniav1.Key
		_, err := store.Snapshot(ctx, f.harmoniaScope(t, f.path, locale), 100, func(page []*harmoniav1.Record) error {
			for _, record := range page {
				if record.GetKey() != nil {
					found = record.GetKey()
				}
			}
			return nil
		})
		require.NoError(t, err)
		require.NotNil(t, found)
		return found
	}

	_, err := f.scope.Pool.Exec(ctx, `
        update project_translation_keys
        set position = null, type = null, metadata = '{"contentKind":"other"}', inline_tags = null,
            plural_category = null, plural_target_only = false
        where id = $1`, f.keyID)
	require.NoError(t, err)
	plain := key("fr")
	require.Zero(t, plain.GetPosition())
	require.Empty(t, plain.GetType())
	require.Empty(t, plain.GetContentKind())
	require.Empty(t, plain.GetInlineTags())
	require.Empty(t, plain.GetPluralCategory())
	require.False(t, plain.GetUnusedPluralForm())

	_, err = f.scope.Pool.Exec(ctx, `
        update project_translation_keys
        set position = 7, type = 'text', metadata = '{"contentKind":"image_url"}', inline_tags = '{"PH_1":"<b>"}',
            plural_category = 'few', plural_target_only = true
        where id = $1`, f.keyID)
	require.NoError(t, err)
	french := key("fr")
	require.Equal(t, int32(7), french.GetPosition())
	require.Equal(t, "text", french.GetType())
	require.Equal(t, "image_url", french.GetContentKind())
	require.Equal(t, map[string]string{"PH_1": "<b>"}, french.GetInlineTags())
	require.Equal(t, "few", french.GetPluralCategory())
	require.True(t, french.GetUnusedPluralForm(), "French has no few")
	require.False(t, key("pl").GetUnusedPluralForm(), "Polish has")

	for change, unlisted := range map[string]bool{
		`is_hidden = true`: false,
		`is_hidden = true, hidden_by_sync_at = now()`:               true,
		`hidden_by_sync_at = null, source_text = ':::callout info'`: true,
		`is_hidden = false, source_text = 'Hello'`:                  false,
	} {
		_, err = f.scope.Pool.Exec(ctx, `update project_translation_keys set is_hidden = false, hidden_by_sync_at = null, source_text = 'Hello' where id = $1`, f.keyID)
		require.NoError(t, err)
		_, err = f.scope.Pool.Exec(ctx, `update project_translation_keys set `+change+` where id = $1`, f.keyID)
		require.NoError(t, err)
		require.Equal(t, unlisted, key("fr").GetUnlisted(), change)
	}
	french = key("fr")

	changes, err := store.Changes(ctx, f.harmoniaScope(t, f.path, "fr"), []harmoniafeed.Change{
		{Kind: harmoniafeed.KindTranslationKey, EntityID: f.keyID, Version: french.GetVersion()},
	})
	require.NoError(t, err)
	require.Len(t, changes, 1)
	require.Equal(t, int32(7), changes[0].GetUpsert().GetKey().GetPosition())
}
