package main

import (
	"slices"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

// A client that follows some strings of a file gets those, whatever else is asked for.
func TestHarmoniaFileStrings(t *testing.T) {
	f := newTaskFixture(t, "admin")
	ctx := t.Context()
	store := harmoniaservice.Store{Pool: f.scope.Pool}
	scope := f.harmoniaScope(t, f.path, "fr")
	addString := func(key string) (id string) {
		t.Helper()
		require.NoError(t, f.scope.Pool.QueryRow(ctx, `
			insert into project_translation_keys (organization_id, project_id, repository_source_file_id, branch_name, key, source_text, normalized_source_text)
			values ($1, $2, $3, $4, $5, 'Text', 'text') returning id::text`,
			f.scope.OrganizationID, f.scope.ProjectID, scope.GetFileId(), scope.GetBranch(), key).Scan(&id))
		return id
	}
	translate := func(keyID string) (id string) {
		t.Helper()
		require.NoError(t, f.scope.Pool.QueryRow(ctx, `
			insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
			values ($1, $2, $3, 'fr', 'Texte', 'draft', 'manual', 'human') returning id::text`,
			f.scope.OrganizationID, f.scope.ProjectID, keyID).Scan(&id))
		return id
	}
	followed, other := addString("followed"), addString("other")
	followedTranslation, otherTranslation := translate(followed), translate(other)

	scope.Kind = harmoniav1.ScopeKind_SCOPE_KIND_FILE_STRINGS
	// The other file's string is in no scope of this file, even when a client names it.
	scope.KeyIds = slices.Sorted(slices.Values([]string{followed, f.otherKey}))
	var records []*harmoniav1.Record
	cursor, err := store.Snapshot(ctx, scope, 500, func(page []*harmoniav1.Record) error {
		records = append(records, page...)
		return nil
	})
	require.NoError(t, err)
	require.NotEmpty(t, cursor)
	require.Len(t, records, 2)
	require.Equal(t, followed, records[0].GetKey().GetId())
	require.Equal(t, followedTranslation, records[1].GetTranslation().GetId())

	changes, err := store.Changes(ctx, scope, []harmoniafeed.Change{
		{Kind: harmoniafeed.KindTranslation, EntityID: followedTranslation, KeyID: followed, Locale: "fr", Version: 1},
		{Kind: harmoniafeed.KindTranslation, EntityID: otherTranslation, KeyID: other, Locale: "fr", Version: 1},
	})
	require.NoError(t, err)
	require.Len(t, changes, 1)
	require.Equal(t, followedTranslation, changes[0].GetUpsert().GetTranslation().GetId())
}

func TestHarmoniaFileActivity(t *testing.T) {
	f := newTaskFixture(t, "admin")
	ctx := t.Context()
	store := harmoniaservice.FileActivityStore{Pool: f.scope.Pool}
	scope := f.harmoniaScope(t, f.path, "fr")
	scope.Kind = harmoniav1.ScopeKind_SCOPE_KIND_FILE_ACTIVITY
	var size string
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `select count(*)::text from project_translation_keys
		where repository_source_file_id = $1 and branch_name = $2`, scope.GetFileId(), scope.GetBranch()).Scan(&size))
	marks := map[string]string{}
	_, err := store.Snapshot(ctx, scope, 500, func(page []*harmoniav1.Record) error {
		for _, record := range page {
			marks[record.GetListStatus().GetId()] = record.GetListStatus().GetMark()
		}
		return nil
	})
	require.NoError(t, err)
	require.Equal(t, size, marks["size"])
	require.Len(t, marks, 3)

	const gone = "00000000-0000-0000-0000-000000000001"
	for _, test := range []struct {
		name   string
		change harmoniafeed.Change
		added  []string
		marks  []string
	}{
		{"a new string", harmoniafeed.Change{Seq: 7, Kind: harmoniafeed.KindTranslationKey, EntityID: f.keyID, Version: 1}, []string{f.keyID}, []string{"strings", "content"}},
		{"a changed string", harmoniafeed.Change{Seq: 7, Kind: harmoniafeed.KindTranslationKey, EntityID: f.keyID, Version: 2}, nil, []string{"content"}},
		{"a translation", harmoniafeed.Change{Seq: 7, Kind: harmoniafeed.KindTranslation, EntityID: gone, KeyID: f.keyID, Version: 2}, nil, []string{"content"}},
		{"a deleted string", harmoniafeed.Change{Seq: 7, Kind: harmoniafeed.KindTranslationKey, EntityID: gone, KeyID: gone, Deleted: true}, nil, []string{"strings", "content"}},
		{"a new string of another file", harmoniafeed.Change{Seq: 7, Kind: harmoniafeed.KindTranslationKey, EntityID: f.otherKey, Version: 1}, nil, nil},
		{"a translation of another file", harmoniafeed.Change{Seq: 7, Kind: harmoniafeed.KindTranslation, EntityID: gone, KeyID: f.otherKey, Version: 1}, nil, nil},
	} {
		t.Run(test.name, func(t *testing.T) {
			changes, err := store.Changes(ctx, scope, []harmoniafeed.Change{test.change})
			require.NoError(t, err)
			var added, changed []string
			for _, change := range changes {
				if key := change.GetUpsert().GetKey(); key != nil {
					added = append(added, key.GetId())
					continue
				}
				require.Equal(t, "7", change.GetUpsert().GetListStatus().GetMark())
				changed = append(changed, change.GetUpsert().GetListStatus().GetId())
			}
			require.Equal(t, test.added, added)
			require.Equal(t, test.marks, changed)
		})
	}
}
