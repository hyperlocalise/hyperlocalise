package main

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/stretchr/testify/require"
)

type screenshotSigningStore struct {
	*memory.Store
}

func (s screenshotSigningStore) PresignUpload(_ context.Context, input objectstore.Upload, ttl time.Duration) (objectstore.SignedRequest, error) {
	return objectstore.SignedRequest{
		URL:       "https://objects.test/upload/" + input.Key,
		Method:    http.MethodPut,
		Headers:   http.Header{"Content-Type": []string{input.ContentType}},
		ExpiresAt: time.Now().Add(ttl),
	}, nil
}

func (s screenshotSigningStore) PresignDownload(_ context.Context, key string, ttl time.Duration) (objectstore.SignedRequest, error) {
	return objectstore.SignedRequest{
		URL:       "https://objects.test/download/" + key,
		Method:    http.MethodGet,
		ExpiresAt: time.Now().Add(ttl),
	}, nil
}

func screenshotObjects(t *testing.T) *objectstore.Registry {
	t.Helper()
	registry, err := objectstore.NewRegistry("r2-primary", map[string]objectstore.Store{
		"r2-primary": screenshotSigningStore{Store: memory.New()},
	})
	require.NoError(t, err)
	return registry
}

func mustScreenshotPNG(t *testing.T, width, height int) []byte {
	t.Helper()
	var buf bytes.Buffer
	require.NoError(t, png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, width, height))))
	return buf.Bytes()
}

func TestScreenshotStoreUploadBindAndList(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	f.sourceFile(t, "locales/en.json")
	home := f.createString(t, "locales/en.json", "home.title", "Home", nil)
	pay := f.createString(t, "locales/en.json", "checkout.pay", "Pay", nil)
	png := mustScreenshotPNG(t, 4, 4)

	created, err := f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
		Filename: "Home screen.PNG", ContentType: "image/png", ByteSize: int64(len(png)),
		Name: strPtr("Home"), Width: intPtr(4), Height: intPtr(4),
		Markers: []screenshotMarkerInput{{
			StringID: home.ID,
			Marker:   &screenshotMarkerBox{Left: 10, Top: 20, Width: 30, Height: 15},
		}},
	})
	require.NoError(t, err)
	require.Equal(t, "upload_pending", created.Screenshot.Status)
	require.Equal(t, "api", created.Screenshot.Source)
	require.Equal(t, "Home_screen.PNG", created.Screenshot.Filename)
	require.Len(t, created.Screenshot.Markers, 1)
	require.Equal(t, home.ID, created.Screenshot.Markers[0].StringID)
	require.Equal(t, "home.title", created.Screenshot.Markers[0].Key)
	objectKey := strings.TrimPrefix(created.Upload.URL, "https://objects.test/upload/")
	_, _, err = f.store.objects.Put(t.Context(), objectstore.PutInput{
		Key: objectKey, Body: bytes.NewReader(png), Size: int64(len(png)), ContentType: "image/png", IfAbsent: true,
	})
	require.NoError(t, err)

	ready, err := f.store.finalizeScreenshot(t.Context(), f.actor, f.project, created.Screenshot.ID, screenshotFinalize{})
	require.NoError(t, err)
	require.Equal(t, "ready", ready.Status)
	require.Equal(t, "api", ready.Source)
	require.NotNil(t, ready.SHA256)
	_, err = f.store.finalizeScreenshot(t.Context(), f.actor, f.project, ready.ID, screenshotFinalize{})
	require.ErrorIs(t, err, errScreenshotNotPending)
	require.NotNil(t, ready.ImageURL)
	require.Contains(t, *ready.ImageURL, "visual-context/")
	require.Equal(t, 4, *ready.Width)
	require.Len(t, ready.Markers, 1)

	added, err := f.store.upsertScreenshotMarkers(t.Context(), f.actor, f.project, ready.ID, []screenshotMarkerInput{{
		Key:    "checkout.pay",
		Marker: &screenshotMarkerBox{Left: 50, Top: 50, Width: 10, Height: 10},
	}})
	require.NoError(t, err)
	require.Equal(t, pay.ID, added[0].StringID)

	listed, total, err := f.store.listScreenshots(t.Context(), f.actor, f.project, screenshotFilters{
		StringID: pay.ID, Status: "ready", Limit: 50,
	})
	require.NoError(t, err)
	require.Equal(t, 1, total)
	require.Len(t, listed, 1)
	require.Len(t, listed[0].Markers, 2)

	markers, err := f.store.listScreenshotMarkers(t.Context(), f.actor, f.project, ready.ID)
	require.NoError(t, err)
	require.Len(t, markers, 2)
	require.Equal(t, home.ID, markers[0].StringID)
	require.Equal(t, pay.ID, markers[1].StringID)
	_, err = f.store.listScreenshotMarkers(t.Context(), f.actor, f.project, uuid.NewString())
	require.ErrorIs(t, err, errScreenshotNotFound)

	require.NoError(t, f.store.deleteScreenshotMarker(t.Context(), f.actor, f.project, ready.ID, added[0].ID))
	got, err := f.store.getScreenshot(t.Context(), f.actor, f.project, ready.ID)
	require.NoError(t, err)
	require.Len(t, got.Markers, 1)
	require.Equal(t, home.ID, got.Markers[0].StringID)

	require.NoError(t, f.store.deleteScreenshot(t.Context(), f.actor, f.project, ready.ID))
	_, err = f.store.getScreenshot(t.Context(), f.actor, f.project, ready.ID)
	require.ErrorIs(t, err, errScreenshotNotFound)
}

func TestScreenshotStoreRefusesChangesFromALimitedOwningTeam(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	f.createString(t, "", "home.title", "Home", nil)
	png := mustScreenshotPNG(t, 4, 4)
	upload := screenshotCreate{
		Filename: "home.png", ContentType: "image/png", ByteSize: int64(len(png)),
		Markers: []screenshotMarkerInput{{Key: "home.title"}},
	}
	created, err := f.store.createScreenshot(t.Context(), f.actor, f.project, upload)
	require.NoError(t, err)
	id := created.Screenshot.ID

	translator := f.member(t, "translator")
	f.joinDefaultTeam(t, translator.UserID)
	_, err = f.store.renameScreenshot(t.Context(), translator, f.project, id, strPtr("Home"))
	require.NoError(t, err)

	f.exec(t, `UPDATE projects SET owning_team_locales = '{fr}' WHERE id = $1`, f.project)
	seen, err := f.store.getScreenshot(t.Context(), translator, f.project, id)
	require.NoError(t, err)
	require.Len(t, seen.Markers, 1)
	markerID := seen.Markers[0].ID

	_, err = f.store.createScreenshot(t.Context(), translator, f.project, upload)
	require.ErrorIs(t, err, errLocaleForbidden)
	_, err = f.store.finalizeScreenshot(t.Context(), translator, f.project, id, screenshotFinalize{})
	require.ErrorIs(t, err, errLocaleForbidden)
	_, err = f.store.renameScreenshot(t.Context(), translator, f.project, id, strPtr("Mine"))
	require.ErrorIs(t, err, errLocaleForbidden)
	_, err = f.store.upsertScreenshotMarkers(t.Context(), translator, f.project, id, upload.Markers)
	require.ErrorIs(t, err, errLocaleForbidden)
	_, err = f.store.acceptScreenshotMarker(t.Context(), translator, f.project, id, markerID)
	require.ErrorIs(t, err, errLocaleForbidden)
	require.ErrorIs(t, f.store.deleteScreenshotMarker(t.Context(), translator, f.project, id, markerID), errLocaleForbidden)
	require.ErrorIs(t, f.store.deleteScreenshot(t.Context(), translator, f.project, id), errLocaleForbidden)
}

func TestScreenshotStoreRejectsInvalidUploadAndAmbiguousKeys(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	f.sourceFile(t, "a.json")
	f.sourceFile(t, "b.json")
	f.createString(t, "a.json", "shared", "A", nil)
	f.createString(t, "b.json", "shared", "B", nil)

	_, err := f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
		Filename: "shot.gif", ContentType: "image/gif", ByteSize: 12,
	})
	require.ErrorIs(t, err, errScreenshotInvalidFilename)

	png := mustScreenshotPNG(t, 2, 2)
	created, err := f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
		Filename: "shot.png", ContentType: "image/png", ByteSize: int64(len(png)),
	})
	require.NoError(t, err)
	_, err = f.store.finalizeScreenshot(t.Context(), f.actor, f.project, created.Screenshot.ID, screenshotFinalize{})
	require.ErrorIs(t, err, errScreenshotUploadMissing)

	_, _, err = f.store.objects.Put(t.Context(), objectstore.PutInput{
		Key:  strings.TrimPrefix(created.Upload.URL, "https://objects.test/upload/"),
		Body: bytes.NewReader([]byte("not-an-image")), Size: int64(len("not-an-image")),
		ContentType: "image/png", IfAbsent: true,
	})
	require.NoError(t, err)
	_, err = f.store.finalizeScreenshot(t.Context(), f.actor, f.project, created.Screenshot.ID, screenshotFinalize{})
	require.ErrorIs(t, err, errScreenshotInvalidImage)
	_, err = f.store.getScreenshot(t.Context(), f.actor, f.project, created.Screenshot.ID)
	require.ErrorIs(t, err, errScreenshotNotFound)

	created, err = f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
		Filename: "ok.png", ContentType: "image/png", ByteSize: int64(len(png)),
	})
	require.NoError(t, err)
	_, err = f.store.upsertScreenshotMarkers(t.Context(), f.actor, f.project, created.Screenshot.ID, []screenshotMarkerInput{{Key: "shared"}})
	require.ErrorIs(t, err, errScreenshotAmbiguousKey)
	added, err := f.store.upsertScreenshotMarkers(t.Context(), f.actor, f.project, created.Screenshot.ID, []screenshotMarkerInput{{
		Key: "shared", FilePath: "b.json",
	}})
	require.NoError(t, err)
	require.Equal(t, "shared", added[0].Key)
	require.Equal(t, "b.json", *added[0].FilePath)
}

func TestScreenshotStoreBindsKeysOnDefaultBranchWhenClonesExist(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	f.sourceFile(t, "en.json")
	main := f.createString(t, "en.json", "home.title", "Home", nil)

	var cloneFile string
	require.NoError(t, f.pool.QueryRow(t.Context(), `INSERT INTO repository_source_files
		(organization_id, project_id, source_path, branch_name)
		VALUES ($1, $2, 'en.json', 'feature-checkout') RETURNING id`,
		f.actor.OrganizationID, f.project).Scan(&cloneFile))
	var clone string
	require.NoError(t, f.pool.QueryRow(t.Context(), `INSERT INTO project_translation_keys
		(organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, branch_name, imported_source_text)
		SELECT organization_id, project_id, $1, key, source_text, normalized_source_text, 'feature-checkout', imported_source_text
		FROM project_translation_keys WHERE id = $2
		RETURNING id`, cloneFile, main.ID).Scan(&clone))
	require.NotEqual(t, main.ID, clone)

	png := mustScreenshotPNG(t, 2, 2)
	created, err := f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
		Filename: "home.png", ContentType: "image/png", ByteSize: int64(len(png)),
	})
	require.NoError(t, err)

	byKey, err := f.store.upsertScreenshotMarkers(t.Context(), f.actor, f.project, created.Screenshot.ID, []screenshotMarkerInput{{
		Key: "home.title", FilePath: "en.json",
	}})
	require.NoError(t, err)
	require.Equal(t, main.ID, byKey[0].StringID)

	byName, err := f.store.upsertScreenshotMarkers(t.Context(), f.actor, f.project, created.Screenshot.ID, []screenshotMarkerInput{{
		Key: "home.title",
	}})
	require.NoError(t, err)
	require.Equal(t, main.ID, byName[0].StringID)

	byCloneID, err := f.store.upsertScreenshotMarkers(t.Context(), f.actor, f.project, created.Screenshot.ID, []screenshotMarkerInput{{
		StringID: clone,
	}})
	require.NoError(t, err)
	require.Equal(t, clone, byCloneID[0].StringID)
}

func TestScreenshotStoreRequiresNativeAndStorage(t *testing.T) {
	f := newDBFixture(t)
	_, err := f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
		Filename: "a.png", ContentType: "image/png", ByteSize: 12,
	})
	require.ErrorIs(t, err, errScreenshotStorageUnavailable)

	f.store.objects = screenshotObjects(t)
	f.exec(t, `UPDATE projects SET source = 'external_tms' WHERE id = $1`, f.project)
	_, err = f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
		Filename: "a.png", ContentType: "image/png", ByteSize: 12,
	})
	require.ErrorIs(t, err, errProjectNotNative)
}

// failingDeleteStore refuses to delete one key.
type failingDeleteStore struct {
	screenshotSigningStore
	failKey *string
}

func (s failingDeleteStore) Delete(ctx context.Context, key string) error {
	if key == *s.failKey {
		return errors.New("delete refused")
	}
	return s.screenshotSigningStore.Delete(ctx, key)
}

func TestSweepStaleScreenshotUploadsKeepsRowsWhoseObjectSurvives(t *testing.T) {
	f := newDBFixture(t)
	failKey := ""
	backing := screenshotSigningStore{Store: memory.New()}
	registry, err := objectstore.NewRegistry("r2-primary", map[string]objectstore.Store{
		"r2-primary": failingDeleteStore{screenshotSigningStore: backing, failKey: &failKey},
	})
	require.NoError(t, err)
	f.store.objects = registry
	png := mustScreenshotPNG(t, 2, 2)

	keys := make([]string, 0, 2)
	ids := make([]string, 0, 2)
	for range 2 {
		created, err := f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
			Filename: "shot.png", ContentType: "image/png", ByteSize: int64(len(png)),
		})
		require.NoError(t, err)
		key := strings.TrimPrefix(created.Upload.URL, "https://objects.test/upload/")
		_, _, err = registry.Put(t.Context(), objectstore.PutInput{
			Key: key, Body: bytes.NewReader(png), Size: int64(len(png)), ContentType: "image/png",
		})
		require.NoError(t, err)
		keys = append(keys, key)
		ids = append(ids, created.Screenshot.ID)
	}
	// Let the creates' own background sweeps finish before the rows turn stale.
	require.Eventually(t, func() bool { return len(screenshotSweepSlots) == 0 }, 5*time.Second, 10*time.Millisecond)
	f.exec(t, `UPDATE project_visual_context_screenshots SET created_at = now() - interval '2 hours'
		WHERE id = ANY($1::uuid[])`, ids)

	failKey = keys[1]
	scope, err := loadProjectScope(t.Context(), f.pool, f.actor, f.project)
	require.NoError(t, err)
	f.store.sweepStaleScreenshotUploads(t.Context(), f.actor, scope)

	_, err = f.store.getScreenshot(t.Context(), f.actor, f.project, ids[0])
	require.ErrorIs(t, err, errScreenshotNotFound)
	_, _, err = backing.Get(t.Context(), keys[0])
	require.ErrorIs(t, err, objectstore.ErrNotFound)

	// The object that failed to delete keeps its row, so the next sweep retries it.
	_, err = f.store.getScreenshot(t.Context(), f.actor, f.project, ids[1])
	require.NoError(t, err)
	failKey = ""
	f.store.sweepStaleScreenshotUploads(t.Context(), f.actor, scope)
	_, err = f.store.getScreenshot(t.Context(), f.actor, f.project, ids[1])
	require.ErrorIs(t, err, errScreenshotNotFound)
	_, _, err = backing.Get(t.Context(), keys[1])
	require.ErrorIs(t, err, objectstore.ErrNotFound)
}

// blockingDeleteStore, once armed, holds every Delete until release is closed.
type blockingDeleteStore struct {
	screenshotSigningStore
	armed   *atomic.Bool
	entered chan struct{}
	release chan struct{}
}

func (s blockingDeleteStore) Delete(ctx context.Context, key string) error {
	if s.armed.Load() {
		select {
		case s.entered <- struct{}{}:
		default:
		}
		select {
		case <-s.release:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	return s.screenshotSigningStore.Delete(ctx, key)
}

// createStaleScreenshotUpload creates an uploaded but unfinalized screenshot and ages it past
// screenshotStaleUploadAge. It returns the screenshot id and its object key.
func createStaleScreenshotUpload(t *testing.T, f dbFixture, registry *objectstore.Registry) (string, string) {
	t.Helper()
	png := mustScreenshotPNG(t, 2, 2)
	created, err := f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
		Filename: "shot.png", ContentType: "image/png", ByteSize: int64(len(png)),
	})
	require.NoError(t, err)
	key := strings.TrimPrefix(created.Upload.URL, "https://objects.test/upload/")
	_, _, err = registry.Put(t.Context(), objectstore.PutInput{
		Key: key, Body: bytes.NewReader(png), Size: int64(len(png)), ContentType: "image/png",
	})
	require.NoError(t, err)
	// Let the create's own background sweep finish before the row turns stale.
	require.Eventually(t, func() bool { return len(screenshotSweepSlots) == 0 }, 5*time.Second, 10*time.Millisecond)
	f.exec(t, `UPDATE project_visual_context_screenshots SET created_at = now() - interval '2 hours'
		WHERE id = $1`, created.Screenshot.ID)
	return created.Screenshot.ID, key
}

func TestSweepStaleScreenshotUploadsBlocksConcurrentFinalize(t *testing.T) {
	f := newDBFixture(t)
	backing := screenshotSigningStore{Store: memory.New()}
	blocking := blockingDeleteStore{
		screenshotSigningStore: backing,
		armed:                  &atomic.Bool{},
		entered:                make(chan struct{}, 1),
		release:                make(chan struct{}),
	}
	registry, err := objectstore.NewRegistry("r2-primary", map[string]objectstore.Store{"r2-primary": blocking})
	require.NoError(t, err)
	f.store.objects = registry
	id, key := createStaleScreenshotUpload(t, f, registry)
	scope, err := loadProjectScope(t.Context(), f.pool, f.actor, f.project)
	require.NoError(t, err)

	// The sweep locks the row and stops just before deleting its object.
	blocking.armed.Store(true)
	swept := make(chan struct{})
	go func() {
		defer close(swept)
		f.store.sweepStaleScreenshotUploads(t.Context(), f.actor, scope)
	}()
	<-blocking.entered

	// Finalize still finds the object, then waits on the sweep's row lock.
	finalized := make(chan error, 1)
	go func() {
		_, err := f.store.finalizeScreenshot(t.Context(), f.actor, f.project, id, screenshotFinalize{})
		finalized <- err
	}()
	require.Eventually(t, func() bool {
		var waiting int
		err := f.pool.QueryRow(t.Context(), `SELECT count(*) FROM pg_stat_activity
			WHERE wait_event_type = 'Lock' AND query LIKE '%SET stored_file_id%'`).Scan(&waiting)
		return err == nil && waiting > 0
	}, 5*time.Second, 10*time.Millisecond, "finalize never waited on the sweep's row lock")

	close(blocking.release)
	<-swept
	require.ErrorIs(t, <-finalized, errScreenshotNotPending)

	_, err = f.store.getScreenshot(t.Context(), f.actor, f.project, id)
	require.ErrorIs(t, err, errScreenshotNotFound)
	_, _, err = backing.Get(t.Context(), key)
	require.ErrorIs(t, err, objectstore.ErrNotFound)
	var storedFiles int
	require.NoError(t, f.pool.QueryRow(t.Context(),
		`SELECT count(*) FROM stored_files WHERE storage_key = $1`, key).Scan(&storedFiles))
	require.Zero(t, storedFiles)
}

func TestSweepStaleScreenshotUploadsSkipsRowsBeingFinalized(t *testing.T) {
	f := newDBFixture(t)
	backing := screenshotSigningStore{Store: memory.New()}
	registry, err := objectstore.NewRegistry("r2-primary", map[string]objectstore.Store{"r2-primary": backing})
	require.NoError(t, err)
	f.store.objects = registry
	id, key := createStaleScreenshotUpload(t, f, registry)
	scope, err := loadProjectScope(t.Context(), f.pool, f.actor, f.project)
	require.NoError(t, err)

	// Hold the row lock the way a finalize does while it commits.
	tx, err := f.pool.Begin(t.Context())
	require.NoError(t, err)
	_, err = tx.Exec(t.Context(), `SELECT 1 FROM project_visual_context_screenshots WHERE id = $1 FOR UPDATE`, id)
	require.NoError(t, err)
	// A sweep that waited on the lock would deadlock with this goroutine, so bound it.
	sweepCtx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	f.store.sweepStaleScreenshotUploads(sweepCtx, f.actor, scope)
	cancel()
	require.NoError(t, tx.Rollback(t.Context()))

	_, _, err = backing.Get(t.Context(), key)
	require.NoError(t, err)
	finalized, err := f.store.finalizeScreenshot(t.Context(), f.actor, f.project, id, screenshotFinalize{})
	require.NoError(t, err)
	require.Equal(t, "ready", finalized.Status)
}

func strPtr(v string) *string { return &v }
func intPtr(v int) *int       { return &v }

func TestScreenshotStoreBranches(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	f.sourceFile(t, "locales/en.json")
	mainHome := f.createString(t, "locales/en.json", "home.title", "Home", nil)
	f.exec(t, `INSERT INTO project_branches (organization_id, project_id, name) VALUES ($1, $2, 'feature')`,
		f.actor.OrganizationID, f.project)
	var branchKey string
	require.NoError(t, f.pool.QueryRow(t.Context(), `
		INSERT INTO project_translation_keys (organization_id, project_id, key, branch_name, source_text, normalized_source_text)
		VALUES ($1, $2, 'home.title', 'feature', 'Home', 'home') RETURNING id::text`,
		f.actor.OrganizationID, f.project).Scan(&branchKey))
	create := func(branch string, marker screenshotMarkerInput) (screenshotCreateResult, error) {
		return f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
			Branch: branch, Filename: "shot.png", ContentType: "image/png", ByteSize: 10,
			Markers: []screenshotMarkerInput{marker},
		})
	}

	onMain, err := create("", screenshotMarkerInput{StringID: mainHome.ID})
	require.NoError(t, err)
	require.Nil(t, onMain.Screenshot.Branch)
	// A key alone resolves on the screenshot's branch, where it is unique.
	onBranch, err := create("feature", screenshotMarkerInput{Key: "home.title"})
	require.NoError(t, err)
	require.Equal(t, "feature", *onBranch.Screenshot.Branch)
	require.Equal(t, branchKey, onBranch.Screenshot.Markers[0].StringID)
	_, err = create("feature", screenshotMarkerInput{StringID: mainHome.ID})
	require.ErrorIs(t, err, errScreenshotBranchMismatch)
	_, err = create("missing", screenshotMarkerInput{StringID: mainHome.ID})
	require.ErrorIs(t, err, errScreenshotBranchNotFound)

	ids := func(branch string) []string {
		t.Helper()
		listed, total, err := f.store.listScreenshots(t.Context(), f.actor, f.project, screenshotFilters{Branch: branch, Limit: 50})
		require.NoError(t, err)
		require.Equal(t, len(listed), total)
		out := []string{}
		for _, item := range listed {
			out = append(out, item.ID)
		}
		return out
	}
	require.Equal(t, []string{onMain.Screenshot.ID}, ids(""))
	require.Equal(t, []string{onMain.Screenshot.ID}, ids("main"))
	require.Equal(t, []string{onBranch.Screenshot.ID, onMain.Screenshot.ID}, ids("feature"))
}

func TestScreenshotStoreReplacementKeepsMarkers(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	f.sourceFile(t, "locales/en.json")
	home := f.createString(t, "locales/en.json", "home.title", "Home", nil)
	original := mustScreenshotPNG(t, 4, 4)

	created, err := f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
		Filename: "home.png", ContentType: "image/png", ByteSize: int64(len(original)), Name: strPtr("Home"),
		Markers: []screenshotMarkerInput{{StringID: home.ID, Marker: &screenshotMarkerBox{Left: 10, Top: 20, Width: 30, Height: 15}}},
	})
	require.NoError(t, err)

	_, err = f.store.createScreenshotReplacement(t.Context(), f.actor, f.project, created.Screenshot.ID, screenshotReplacementCreate{
		Filename: "home.png", ContentType: "image/png", ByteSize: 10,
	})
	require.ErrorIs(t, err, errScreenshotNotReady)

	putScreenshotObject(t, f, created.Upload.URL, original)
	ready, err := f.store.finalizeScreenshot(t.Context(), f.actor, f.project, created.Screenshot.ID, screenshotFinalize{})
	require.NoError(t, err)

	byName, total, err := f.store.listScreenshots(t.Context(), f.actor, f.project, screenshotFilters{Name: "Home", Limit: 50})
	require.NoError(t, err)
	require.Equal(t, 1, total)
	require.Equal(t, ready.ID, byName[0].ID)
	_, total, err = f.store.listScreenshots(t.Context(), f.actor, f.project, screenshotFilters{Name: "Checkout", Limit: 50})
	require.NoError(t, err)
	require.Zero(t, total)

	replacementImage := mustScreenshotPNG(t, 8, 6)
	replacement, err := f.store.createScreenshotReplacement(t.Context(), f.actor, f.project, ready.ID, screenshotReplacementCreate{
		Filename: "home v2.png", ContentType: "image/png", ByteSize: int64(len(replacementImage)),
	})
	require.NoError(t, err)
	require.Equal(t, "home_v2.png", replacement.Replacement.Filename)

	_, err = f.store.finalizeScreenshotReplacement(t.Context(), f.actor, f.project, ready.ID, replacement.Replacement.ID,
		screenshotReplacementFinalize{Filename: replacement.Replacement.Filename})
	require.ErrorIs(t, err, errScreenshotUploadMissing)

	putScreenshotObject(t, f, replacement.Upload.URL, replacementImage)
	result, err := f.store.finalizeScreenshotReplacement(t.Context(), f.actor, f.project, ready.ID, replacement.Replacement.ID,
		screenshotReplacementFinalize{Filename: replacement.Replacement.Filename})
	require.NoError(t, err)
	require.Nil(t, result.Match, "no relocation without a match queue")
	replaced := result.Screenshot
	require.Equal(t, "home_v2.png", replaced.Filename)
	require.Equal(t, 8, *replaced.Width)
	require.Equal(t, 6, *replaced.Height)
	require.Equal(t, "Home", *replaced.Name)
	require.Len(t, replaced.Markers, 1)
	require.Equal(t, home.ID, replaced.Markers[0].StringID)
	require.Equal(t, 30.0, replaced.Markers[0].Marker.Width)
	require.Contains(t, *replaced.ImageURL, replacement.Replacement.ID+"-home_v2.png")

	objects, err := f.store.objects.Resolve(f.store.objects.DefaultLocationID())
	require.NoError(t, err)
	_, err = objects.Stat(t.Context(), strings.TrimPrefix(created.Upload.URL, "https://objects.test/upload/"))
	require.ErrorIs(t, err, objectstore.ErrNotFound)

	_, err = f.store.finalizeScreenshotReplacement(t.Context(), f.actor, f.project, ready.ID, replacement.Replacement.ID,
		screenshotReplacementFinalize{Filename: replacement.Replacement.Filename})
	require.ErrorIs(t, err, errScreenshotReplacementApplied)
}

func putScreenshotObject(t *testing.T, f dbFixture, uploadURL string, data []byte) {
	t.Helper()
	_, _, err := f.store.objects.Put(t.Context(), objectstore.PutInput{
		Key: strings.TrimPrefix(uploadURL, "https://objects.test/upload/"), Body: bytes.NewReader(data),
		Size: int64(len(data)), ContentType: "image/png", IfAbsent: true,
	})
	require.NoError(t, err)
}

type recordingMatchQueue struct {
	ids []string
	err error
}

func (q *recordingMatchQueue) enqueue(_ context.Context, processID string) error {
	q.ids = append(q.ids, processID)
	return q.err
}

// readyScreenshot creates and finalizes a 4x4 screenshot with the given markers.
func readyScreenshot(t *testing.T, f dbFixture, name string, markers []screenshotMarkerInput) screenshot {
	t.Helper()
	image := mustScreenshotPNG(t, 4, 4)
	created, err := f.store.createScreenshot(t.Context(), f.actor, f.project, screenshotCreate{
		Filename: "shot.png", ContentType: "image/png", ByteSize: int64(len(image)), Name: strPtr(name), Markers: markers,
	})
	require.NoError(t, err)
	putScreenshotObject(t, f, created.Upload.URL, image)
	ready, err := f.store.finalizeScreenshot(t.Context(), f.actor, f.project, created.Screenshot.ID, screenshotFinalize{})
	require.NoError(t, err)
	return ready
}

func TestScreenshotStoreMatchReviewAndCoverage(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	f.sourceFile(t, "locales/en.json")
	home := f.createString(t, "locales/en.json", "home.title", "Home", nil)
	pay := f.createString(t, "locales/en.json", "checkout.pay", "Pay", nil)
	f.createString(t, "locales/en.json", "checkout.total", "Total", nil)
	shot := readyScreenshot(t, f, "Home", []screenshotMarkerInput{{StringID: home.ID, Marker: &screenshotMarkerBox{Left: 1, Top: 1, Width: 10, Height: 10}}})

	_, err := f.store.createScreenshotMatch(t.Context(), f.actor, f.project, shot.ID, screenshotMatchCreate{})
	require.ErrorIs(t, err, errScreenshotMatchingUnavailable)

	queue := &recordingMatchQueue{}
	f.store.matches = queue
	_, err = f.store.createScreenshotMatch(t.Context(), f.actor, f.project, shot.ID, screenshotMatchCreate{FilePath: "locales/en.json", Keys: []string{"x"}})
	require.ErrorIs(t, err, errScreenshotMatchScope)
	_, err = f.store.createScreenshotMatch(t.Context(), f.actor, f.project, shot.ID, screenshotMatchCreate{FilePath: "missing.json"})
	require.ErrorIs(t, err, errSourceFileNotFound)
	_, err = f.store.createScreenshotMatch(t.Context(), f.actor, f.project, shot.ID, screenshotMatchCreate{Keys: []string{"nope"}})
	require.ErrorIs(t, err, errStringNotFound)

	match, err := f.store.createScreenshotMatch(t.Context(), f.actor, f.project, shot.ID, screenshotMatchCreate{
		StringIDs: []string{pay.ID}, Keys: []string{"checkout.pay", "checkout.total"},
	})
	require.NoError(t, err)
	require.Equal(t, "queued", match.Status)
	require.Equal(t, []string{match.ID}, queue.ids)
	var keyIDs []string
	require.NoError(t, f.pool.QueryRow(t.Context(),
		`SELECT translation_key_ids::text[] FROM project_visual_context_match_processes WHERE id=$1`, match.ID).Scan(&keyIDs))
	require.Len(t, keyIDs, 2)

	_, err = f.store.createScreenshotMatch(t.Context(), f.actor, f.project, shot.ID, screenshotMatchCreate{})
	require.ErrorIs(t, err, errScreenshotMatchInProgress)

	// The lambda completes the run with one automatic marker.
	_, err = f.pool.Exec(t.Context(), `
		UPDATE project_visual_context_match_processes
		SET status='completed', checked_strings_count=2, bound_strings_count=1, completed_at=now() WHERE id=$1`, match.ID)
	require.NoError(t, err)
	_, err = f.pool.Exec(t.Context(), `
		INSERT INTO project_visual_context_bindings (organization_id, project_id, screenshot_id, translation_key_id,
			marker_left, marker_top, marker_width, marker_height, source, match_process_id)
		VALUES ($1,$2,$3,$4,20,20,10,5,'auto',$5)`, f.actor.OrganizationID, f.project, shot.ID, pay.ID, match.ID)
	require.NoError(t, err)

	got, err := f.store.getScreenshotMatch(t.Context(), f.actor, f.project, shot.ID, match.ID)
	require.NoError(t, err)
	require.Equal(t, "completed", got.Status)
	require.Equal(t, 1, *got.BoundStrings)
	require.Len(t, got.Markers, 1)
	require.Equal(t, "auto", got.Markers[0].Source)
	require.Equal(t, "checkout.pay", got.Markers[0].Key)
	_, err = f.store.getScreenshotMatch(t.Context(), f.actor, f.project, shot.ID, uuid.NewString())
	require.ErrorIs(t, err, errScreenshotMatchNotFound)

	review, total, err := f.store.listScreenshots(t.Context(), f.actor, f.project, screenshotFilters{NeedsReview: true, Limit: 50})
	require.NoError(t, err)
	require.Equal(t, 1, total)
	require.Equal(t, shot.ID, review[0].ID)

	coverage, err := f.store.screenshotCoverage(t.Context(), f.actor, f.project, "")
	require.NoError(t, err)
	require.Equal(t, "main", coverage.Branch)
	require.Equal(t, screenshotCoverageCounts{TotalStrings: 3, CoveredStrings: 1, PendingStrings: 1, UncoveredStrings: 1}, coverage.screenshotCoverageCounts)
	require.Len(t, coverage.Files, 1)
	require.Equal(t, "locales/en.json", *coverage.Files[0].FilePath)

	accepted, err := f.store.acceptScreenshotMarker(t.Context(), f.actor, f.project, shot.ID, got.Markers[0].ID)
	require.NoError(t, err)
	require.Equal(t, "manual", accepted.Source)
	require.Equal(t, 10.0, accepted.Marker.Width)
	_, err = f.store.acceptScreenshotMarker(t.Context(), f.actor, f.project, shot.ID, uuid.NewString())
	require.ErrorIs(t, err, errScreenshotMarkerNotFound)
	coverage, err = f.store.screenshotCoverage(t.Context(), f.actor, f.project, "main")
	require.NoError(t, err)
	require.Equal(t, 2, coverage.CoveredStrings)
	_, total, err = f.store.listScreenshots(t.Context(), f.actor, f.project, screenshotFilters{NeedsReview: true, Limit: 50})
	require.NoError(t, err)
	require.Zero(t, total)

	renamed, err := f.store.renameScreenshot(t.Context(), f.actor, f.project, shot.ID, strPtr("  Home v2 "))
	require.NoError(t, err)
	require.Equal(t, "Home v2", *renamed.Name)
	_, err = f.store.renameScreenshot(t.Context(), f.actor, f.project, shot.ID, strPtr(" "))
	require.ErrorIs(t, err, errScreenshotNameRequired)
	_, err = f.store.renameScreenshot(t.Context(), f.actor, f.project, uuid.NewString(), strPtr("x"))
	require.ErrorIs(t, err, errScreenshotNotFound)
}

func TestScreenshotStoreReplacementQueuesRelocation(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	f.sourceFile(t, "locales/en.json")
	home := f.createString(t, "locales/en.json", "home.title", "Home", nil)
	shot := readyScreenshot(t, f, "Home", []screenshotMarkerInput{{StringID: home.ID, Marker: &screenshotMarkerBox{Left: 1, Top: 1, Width: 10, Height: 10}}})
	queue := &recordingMatchQueue{}
	f.store.matches = queue

	replace := func(relocate *bool) screenshotReplacementResult {
		t.Helper()
		image := mustScreenshotPNG(t, 6, 6)
		replacement, err := f.store.createScreenshotReplacement(t.Context(), f.actor, f.project, shot.ID, screenshotReplacementCreate{
			Filename: "home.png", ContentType: "image/png", ByteSize: int64(len(image)),
		})
		require.NoError(t, err)
		putScreenshotObject(t, f, replacement.Upload.URL, image)
		result, err := f.store.finalizeScreenshotReplacement(t.Context(), f.actor, f.project, shot.ID, replacement.Replacement.ID,
			screenshotReplacementFinalize{Filename: replacement.Replacement.Filename, Relocate: relocate})
		require.NoError(t, err)
		return result
	}

	result := replace(nil)
	require.NotNil(t, result.Match)
	require.True(t, result.Match.Relocate)
	require.Equal(t, []string{result.Match.ID}, queue.ids)
	var relocate bool
	require.NoError(t, f.pool.QueryRow(t.Context(),
		`SELECT relocate_bindings FROM project_visual_context_match_processes WHERE id=$1`, result.Match.ID).Scan(&relocate))
	require.True(t, relocate)

	// The relocation run flags the marker; posting it again clears the flag.
	_, err := f.pool.Exec(t.Context(), `
		UPDATE project_visual_context_match_processes SET status='completed', completed_at=now() WHERE id=$1`, result.Match.ID)
	require.NoError(t, err)
	_, err = f.pool.Exec(t.Context(), `UPDATE project_visual_context_bindings SET missing_from_image=true WHERE screenshot_id=$1`, shot.ID)
	require.NoError(t, err)
	got, err := f.store.getScreenshot(t.Context(), f.actor, f.project, shot.ID)
	require.NoError(t, err)
	require.True(t, got.Markers[0].MissingFromImage)
	_, err = f.store.upsertScreenshotMarkers(t.Context(), f.actor, f.project, shot.ID, []screenshotMarkerInput{{
		StringID: home.ID, Marker: &screenshotMarkerBox{Left: 2, Top: 2, Width: 10, Height: 10},
	}})
	require.NoError(t, err)
	got, err = f.store.getScreenshot(t.Context(), f.actor, f.project, shot.ID)
	require.NoError(t, err)
	require.False(t, got.Markers[0].MissingFromImage)

	noRelocate := false
	result = replace(&noRelocate)
	require.Nil(t, result.Match)
	require.Len(t, queue.ids, 1)

	queue.err = errors.New("sqs down")
	result = replace(nil)
	require.Equal(t, "failed", result.Match.Status)
	require.Equal(t, "enqueue_failed", *result.Match.Error)

	// An active run must not fail the replacement: the new image is kept and no run is added.
	queue.err = nil
	active, err := f.store.createScreenshotMatch(t.Context(), f.actor, f.project, shot.ID, screenshotMatchCreate{})
	require.NoError(t, err)
	before := got.Filename
	result = replace(nil)
	require.Nil(t, result.Match)
	require.Equal(t, before, result.Screenshot.Filename)
	var runs int
	require.NoError(t, f.pool.QueryRow(t.Context(), `
		SELECT count(*) FROM project_visual_context_match_processes
		WHERE screenshot_id=$1 AND status IN ('queued','in_progress')`, shot.ID).Scan(&runs))
	require.Equal(t, 1, runs)
	require.Equal(t, active.ID, queue.ids[len(queue.ids)-1])
}

// A retried finalize of the same replacement shares its upload key. When its swap fails after
// another call committed that key, cleanup must keep the screenshot's live image.
func TestScreenshotStoreReplacementCleanupKeepsCommittedUpload(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	ready := readyScreenshot(t, f, "Home", nil)
	objects, err := f.store.objects.Resolve(f.store.objects.DefaultLocationID())
	require.NoError(t, err)
	location := f.store.objects.DefaultLocationID()

	upload := func() (screenshotReplacementCreateResult, string) {
		image := mustScreenshotPNG(t, 8, 6)
		replacement, err := f.store.createScreenshotReplacement(t.Context(), f.actor, f.project, ready.ID, screenshotReplacementCreate{
			Filename: "home.png", ContentType: "image/png", ByteSize: int64(len(image)),
		})
		require.NoError(t, err)
		putScreenshotObject(t, f, replacement.Upload.URL, image)
		return replacement, strings.TrimPrefix(replacement.Upload.URL, "https://objects.test/upload/")
	}

	applied, appliedKey := upload()
	_, err = f.store.finalizeScreenshotReplacement(t.Context(), f.actor, f.project, ready.ID, applied.Replacement.ID,
		screenshotReplacementFinalize{Filename: applied.Replacement.Filename})
	require.NoError(t, err)

	// The losing call of a concurrent pair: its UPDATE matched no row.
	err = f.store.discardReplacementUpload(t.Context(), f.actor, f.project, ready.ID, location, appliedKey, errScreenshotChanged)
	require.ErrorIs(t, err, errScreenshotReplacementApplied)
	_, err = objects.Stat(t.Context(), appliedKey)
	require.NoError(t, err, "the screenshot's image must survive")

	// An upload the screenshot does not point at is still dropped.
	_, orphanKey := upload()
	err = f.store.discardReplacementUpload(t.Context(), f.actor, f.project, ready.ID, location, orphanKey, errScreenshotChanged)
	require.ErrorIs(t, err, errScreenshotChanged)
	_, err = objects.Stat(t.Context(), orphanKey)
	require.ErrorIs(t, err, objectstore.ErrNotFound)
}

// A finalize still in flight holds the screenshot row; cleanup waits for it rather than delete
// an upload that finalize is about to commit.
func TestScreenshotStoreReplacementCleanupWaitsForInFlightFinalize(t *testing.T) {
	f := newDBFixture(t)
	f.store.objects = screenshotObjects(t)
	ready := readyScreenshot(t, f, "Home", nil)
	objects, err := f.store.objects.Resolve(f.store.objects.DefaultLocationID())
	require.NoError(t, err)
	image := mustScreenshotPNG(t, 8, 6)
	replacement, err := f.store.createScreenshotReplacement(t.Context(), f.actor, f.project, ready.ID, screenshotReplacementCreate{
		Filename: "home.png", ContentType: "image/png", ByteSize: int64(len(image)),
	})
	require.NoError(t, err)
	putScreenshotObject(t, f, replacement.Upload.URL, image)
	newKey := strings.TrimPrefix(replacement.Upload.URL, "https://objects.test/upload/")

	inFlight, err := f.pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = inFlight.Rollback(t.Context()) }()
	require.NoError(t, lockScreenshotRow(t.Context(), inFlight, f.actor, f.project, ready.ID))

	done := make(chan error, 1)
	go func() {
		done <- f.store.discardReplacementUpload(t.Context(), f.actor, f.project, ready.ID,
			f.store.objects.DefaultLocationID(), newKey, errScreenshotChanged)
	}()
	select {
	case err := <-done:
		t.Fatalf("cleanup did not wait for the in-flight finalize: %v", err)
	case <-time.After(200 * time.Millisecond):
	}

	_, err = inFlight.Exec(t.Context(), `UPDATE project_visual_context_screenshots SET object_key=$2 WHERE id=$1`, ready.ID, newKey)
	require.NoError(t, err)
	require.NoError(t, inFlight.Commit(t.Context()))

	require.ErrorIs(t, <-done, errScreenshotReplacementApplied)
	_, err = objects.Stat(t.Context(), newKey)
	require.NoError(t, err, "the committed image must survive")
}
