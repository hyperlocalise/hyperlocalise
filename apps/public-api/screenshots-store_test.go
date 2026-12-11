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
