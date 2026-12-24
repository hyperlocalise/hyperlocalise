package visualcapture

import (
	"context"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/jackc/pgx/v5"
)

// DigestCheck names a capture and the digest of the bundle a client has for it.
type DigestCheck struct {
	// SourceType stands in for a missing SourceInstance, as PreviewInput.SourceInstance does.
	SourceType     string   `json:"sourceType"`
	SourceInstance string   `json:"sourceInstance"`
	ScreenID       string   `json:"screenId"`
	Locale         string   `json:"locale"`
	Viewport       Viewport `json:"viewport"`
	Variant        *string  `json:"variant"`
	Digest         string   `json:"digest"`
	// FitHeight is PreviewInput.FitHeight.
	FitHeight bool `json:"fitHeight"`
}

// DigestCheckResult says whether the client needs to upload the capture at Index.
type DigestCheckResult struct {
	Index      int     `json:"index"`
	Status     string  `json:"status"`
	CaptureID  *string `json:"captureId"`
	RevisionID *string `json:"revisionId"`
	Revision   *int    `json:"revision"`
}

// CheckDigests tells a client which captures it needs to upload. For each capture on the
// branch it compares the digest the client computed with the latest ready revision's:
// `unchanged` needs no upload, `changed` and `new` do. A preview is also `changed` when it
// shows a string that was added to the project after it, because an upload binds it.
func (s Store) CheckDigests(ctx context.Context, scope Scope, captures []DigestCheck) ([]DigestCheckResult, error) {
	if len(captures) == 0 || len(captures) > MaxDigestChecks {
		return nil, failure(400, "invalid_project_payload", "Send 1 to 500 captures")
	}
	n := len(captures)
	types, instances, screens, locales, variants := make([]string, n), make([]string, n), make([]string, n), make([]string, n), make([]string, n)
	widths, heights, fits := make([]int32, n), make([]int32, n), make([]bool, n)
	for i := range captures {
		capture := &captures[i]
		if err := normalizeDigestCheck(capture); err != nil {
			return nil, err
		}
		types[i], instances[i], screens[i], locales[i], variants[i] = capture.SourceType, capture.SourceInstance, capture.ScreenID, capture.Locale, *capture.Variant
		widths[i], heights[i], fits[i] = int32(capture.Viewport.Width), int32(capture.Viewport.Height), capture.FitHeight
	}
	rows, err := s.Pool.Query(ctx, `
        select w.idx::int - 1, m.id::text, v.id::text, v.revision, v.content_digest, coalesce(late.found, false)
        from unnest($5::text[], $6::text[], $7::text[], $8::int[], $9::int[], $10::text[], $11::text[], $12::boolean[])
            with ordinality as w(source_instance, screen_id, locale, width, height, variant, source_type, fit_height, idx)
        left join lateral (`+matchCaptureSQL+`) m on true
        left join lateral (
            select r.id, r.revision, r.content_digest, r.preview_manifest, r.created_at
            from project_visual_context_asset_revisions r
            where r.capture_id = m.id and r.status = 'ready'
            order by r.revision desc
            limit 1
        ) v on true
        left join lateral (
            select true as found
            from jsonb_array_elements(v.preview_manifest->'nodes') as n(node)
            where not exists (
                select 1 from project_visual_context_occurrences o
                where o.revision_id = v.id and o.node_id = n.node->>'id'
            ) and (
                select count(*) = 1 and bool_and(k.created_at > v.created_at)
                from project_translation_keys k
                left join repository_source_files f on f.id = k.repository_source_file_id
                where k.organization_id = $1 and k.project_id = $2 and k.branch_name = $4
                  and k.key = n.node->>'key'
                  and (coalesce(n.node->>'sourcePath', '') = '' or f.source_path = n.node->>'sourcePath')
            )
            limit 1
        ) late on true
        order by w.idx`,
		scope.OrganizationID, scope.ProjectID, scope.BranchID, scope.Branch,
		instances, screens, locales, widths, heights, variants, types, fits,
	)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (DigestCheckResult, error) {
		var result DigestCheckResult
		var digest *string
		var late bool
		if err := row.Scan(&result.Index, &result.CaptureID, &result.RevisionID, &result.Revision, &digest, &late); err != nil {
			return result, err
		}
		switch {
		case result.RevisionID == nil:
			result.Status = DigestNew
		case digest != nil && *digest == captures[result.Index].Digest && !late:
			result.Status = DigestUnchanged
		default:
			result.Status = DigestChanged
		}
		return result, nil
	})
}

func normalizeDigestCheck(capture *DigestCheck) error {
	invalid := func(message string) error {
		return failure(400, "invalid_project_payload", message)
	}
	capture.SourceType = strings.TrimSpace(capture.SourceType)
	capture.SourceInstance = strings.TrimSpace(capture.SourceInstance)
	capture.ScreenID = strings.TrimSpace(capture.ScreenID)
	capture.Locale = strings.TrimSpace(capture.Locale)
	if capture.SourceInstance == "" && capture.SourceType == "" || len(capture.SourceInstance) > MaxIDLen ||
		capture.ScreenID == "" || len(capture.ScreenID) > MaxIDLen {
		return invalid("A capture needs a sourceInstance and screenId of at most 512 bytes")
	}
	if capture.Locale == "" || len(capture.Locale) > MaxLocaleLen {
		return invalid("A capture needs a locale")
	}
	if capture.Viewport.Width < 1 || capture.Viewport.Width > MaxViewport ||
		capture.Viewport.Height < 1 || capture.Viewport.Height > MaxViewport {
		return invalid("Viewport width and height must be between 1 and 10000")
	}
	variant := previewbundle.DefaultVariant
	if capture.Variant != nil {
		if trimmed := strings.TrimSpace(*capture.Variant); trimmed != "" {
			variant = trimmed
		}
	}
	if len(variant) > MaxIDLen {
		return invalid("Variant must be at most 512 bytes")
	}
	capture.Variant = &variant
	capture.Digest = strings.ToLower(strings.TrimSpace(capture.Digest))
	if !previewbundle.IsDigest(capture.Digest) {
		return invalid(`Each capture needs a digest of the form "sha256:<64 hex digits>"`)
	}
	return nil
}
