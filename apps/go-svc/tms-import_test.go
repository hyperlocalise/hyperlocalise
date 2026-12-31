package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsauth"
	"github.com/hyperlocalise/hyperlocalise/internal/tmscatalog"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func TestRequireTMSConnectionRejectsMissingIDs(t *testing.T) {
	t.Parallel()

	_, err := requireTMSConnection(t.Context(), nil, "org-1", tmsImportRequest{CredentialID: "", ExternalID: "ext-1"})
	var failure *tmsFailure
	if !errors.As(err, &failure) || failure.Status != http.StatusBadRequest {
		t.Fatalf("err = %v", err)
	}
	_, err = requireTMSConnection(t.Context(), nil, "org-1", tmsImportRequest{CredentialID: "cred-1", ExternalID: ""})
	if !errors.As(err, &failure) || failure.Status != http.StatusBadRequest {
		t.Fatalf("err = %v", err)
	}
}

func TestTMSResourcesMapsCounts(t *testing.T) {
	t.Parallel()

	count := 4
	source := "en"
	resources := []tmscatalog.Resource{{
		ExternalID:    "g-1",
		Name:          "Brand",
		SourceLocale:  &source,
		TargetLocales: []string{"fr"},
		Count:         &count,
	}}
	glossaries := tmsResources(resources, true)
	if glossaries[0].TermCount == nil || *glossaries[0].TermCount != 4 || glossaries[0].SegmentCount != nil {
		t.Fatalf("glossaries = %#v", glossaries)
	}
	memories := tmsResources(resources, false)
	if memories[0].SegmentCount == nil || *memories[0].SegmentCount != 4 || memories[0].TermCount != nil {
		t.Fatalf("memories = %#v", memories)
	}
}

func TestAsGlossaryAndMemoryFailure(t *testing.T) {
	t.Parallel()

	err := &tmsFailure{Status: http.StatusConflict, Code: "tms_not_connected", Message: "That TMS is no longer connected to this workspace"}
	var glossary *glossaryError
	if wrapped := asGlossaryFailure(err); !errors.As(wrapped, &glossary) || glossary.status != http.StatusConflict || glossary.code != "tms_not_connected" || glossary.message != err.Message {
		t.Fatalf("glossary = %#v from %v", glossary, wrapped)
	}
	var memory *memoryError
	if wrapped := asMemoryFailure(err); !errors.As(wrapped, &memory) || memory.status != http.StatusConflict || memory.code != "tms_not_connected" || memory.message != err.Message {
		t.Fatalf("memory = %#v from %v", memory, wrapped)
	}
	plain := errors.New("db down")
	if !errors.Is(asGlossaryFailure(plain), plain) || !errors.Is(asMemoryFailure(plain), plain) {
		t.Fatal("plain errors should pass through")
	}
}

func TestRequireTMSConnectionActiveAndStale(t *testing.T) {
	t.Parallel()

	payload := tmsImportRequest{CredentialID: "cred-active", ExternalID: "tb-1"}
	active := tmsStubDB{row: tmsScanRow{values: []any{"cred-active", "crowdin", "Crowdin"}}}
	conn, err := requireTMSConnection(t.Context(), active, "org-1", payload)
	if err != nil {
		t.Fatalf("active: %v", err)
	}
	if conn.CredentialID != "cred-active" || conn.ProviderKind != "crowdin" {
		t.Fatalf("conn = %#v", conn)
	}

	stale := tmsStubDB{row: tmsScanRow{values: []any{"cred-other", "crowdin", "Crowdin"}}}
	_, err = requireTMSConnection(t.Context(), stale, "org-1", payload)
	assertTMSFailure(t, err, http.StatusConflict, "tms_not_connected", "That TMS is no longer connected to this workspace")

	missing := tmsStubDB{row: tmsScanRow{err: pgx.ErrNoRows}}
	_, err = requireTMSConnection(t.Context(), missing, "org-1", payload)
	assertTMSFailure(t, err, http.StatusConflict, "tms_not_connected", "That TMS is no longer connected to this workspace")
}

func assertTMSFailure(t *testing.T, err error, status int, code, message string) {
	t.Helper()
	var failure *tmsFailure
	if !errors.As(err, &failure) || failure.Status != status || failure.Code != code || failure.Message != message {
		t.Fatalf("err = %#v (%v), want status=%d code=%q message=%q", failure, err, status, code, message)
	}
}

type stubTMSMinter struct {
	token *tmsauth.AccessToken
	err   error
}

func (s stubTMSMinter) Mint(context.Context, tmsauth.MintRequest) (*tmsauth.AccessToken, error) {
	return s.token, s.err
}

type tmsScanRow struct {
	err    error
	values []any
}

func (r tmsScanRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	if len(dest) != len(r.values) {
		return fmt.Errorf("scan dest %d values %d", len(dest), len(r.values))
	}
	for i, d := range dest {
		s, ok := r.values[i].(string)
		if !ok {
			return fmt.Errorf("scan dest %d: want string, got %T", i, r.values[i])
		}
		ptr, ok := d.(*string)
		if !ok {
			return fmt.Errorf("scan dest %d: want *string, got %T", i, d)
		}
		*ptr = s
	}
	return nil
}

type tmsStubDB struct {
	row pgx.Row
}

func (db tmsStubDB) Query(context.Context, string, ...any) (pgx.Rows, error) {
	return nil, errors.New("unused")
}

func (db tmsStubDB) QueryRow(context.Context, string, ...any) pgx.Row {
	return db.row
}

func (db tmsStubDB) Exec(context.Context, string, ...any) (pgconn.CommandTag, error) {
	return pgconn.CommandTag{}, errors.New("unused")
}
