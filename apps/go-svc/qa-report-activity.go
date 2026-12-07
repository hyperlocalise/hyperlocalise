package main

import (
	"context"
	"encoding/json"
	"slices"
	"sort"

	"github.com/jackc/pgx/v5"
)

// QA reviewer actions are written to the activity log of the strings they touch, in the same
// transaction as the change, so the editor's activity and QA history show who ignored, marked or
// reclassified an issue. One event per string and locale; a bulk review writes them all in one
// insert. Payloads carry ids and check types only, never the translation or a reviewer's reason.
const (
	qaActivityFindingIgnored      = "string_segment_qa_finding_ignored"
	qaActivityFindingReopened     = "string_segment_qa_finding_reopened"
	qaActivityErrorMarked         = "string_segment_qa_error_marked"
	qaActivityErrorRemoved        = "string_segment_qa_error_removed"
	qaActivityFindingReclassified = "string_segment_qa_finding_reclassified"
)

type qaSegmentActivity struct {
	segmentID    string
	targetLocale string
	projectID    string
	sourcePath   string
	checkTypes   []string
	findingCount int
}

// qaSegmentActivitiesFromFindings groups findings by string and locale. Findings on deleted
// keys have no string to log against and are skipped.
func qaSegmentActivitiesFromFindings(findings []qaFindingRow) []qaSegmentActivity {
	type groupKey struct{ segmentID, locale string }
	index := map[groupKey]int{}
	activities := []qaSegmentActivity{}
	for _, finding := range findings {
		if finding.TranslationKeyID == nil || *finding.TranslationKeyID == "" {
			continue
		}
		key := groupKey{*finding.TranslationKeyID, finding.TargetLocale}
		position, ok := index[key]
		if !ok {
			position = len(activities)
			index[key] = position
			sourcePath := ""
			if finding.SourcePath != nil {
				sourcePath = *finding.SourcePath
			}
			activities = append(activities, qaSegmentActivity{
				segmentID: key.segmentID, targetLocale: key.locale, projectID: finding.ProjectID, sourcePath: sourcePath,
			})
		}
		activity := &activities[position]
		activity.findingCount++
		if !slices.Contains(activity.checkTypes, finding.CheckType) {
			activity.checkTypes = append(activity.checkTypes, finding.CheckType)
		}
	}
	for i := range activities {
		sort.Strings(activities[i].checkTypes)
	}
	return activities
}

func (activity qaSegmentActivity) payload(extra map[string]any) map[string]any {
	fileName := filenameFromSourcePath(activity.sourcePath)
	payload := map[string]any{
		"projectId":    activity.projectID,
		"segmentId":    activity.segmentID,
		"targetLocale": activity.targetLocale,
		"checkTypes":   activity.checkTypes,
	}
	if activity.sourcePath != "" {
		payload["sourcePath"] = activity.sourcePath
		payload["fileName"] = fileName
		payload["name"] = fileName
	}
	if activity.findingCount > 1 {
		payload["itemCount"] = activity.findingCount
	}
	for key, value := range extra {
		payload[key] = value
	}
	return payload
}

// insertQaSegmentActivity writes one event per activity in a single statement.
func insertQaSegmentActivity(ctx context.Context, tx pgx.Tx, actor qaReportActor, eventType string, activities []qaSegmentActivity, extra map[string]any) error {
	if len(activities) == 0 {
		return nil
	}
	if err := fillQaActivitySourcePaths(ctx, tx, actor.organizationID, activities); err != nil {
		return err
	}
	segmentIDs := make([]string, 0, len(activities))
	payloads := make([]string, 0, len(activities))
	for _, activity := range activities {
		encoded, err := json.Marshal(activity.payload(extra))
		if err != nil {
			return err
		}
		segmentIDs = append(segmentIDs, activity.segmentID)
		payloads = append(payloads, string(encoded))
	}
	_, err := tx.Exec(ctx, `
        insert into organization_activity_events (
            organization_id, actor_kind, actor_user_id, event_type, target_kind, target_id, payload
        )
        select $1, 'user', $2, $3, 'string_segment', item.segment_id, item.payload::jsonb
        from unnest($4::text[], $5::text[]) as item(segment_id, payload)`,
		actor.organizationID, actor.userID, eventType, segmentIDs, payloads)
	return err
}

// fillQaActivitySourcePaths takes each string's file from its key, as the editor's activity
// list filters on it; a finding's own source path can be missing or stale.
func fillQaActivitySourcePaths(ctx context.Context, tx pgx.Tx, organizationID string, activities []qaSegmentActivity) error {
	ids := make([]string, 0, len(activities))
	for _, activity := range activities {
		ids = append(ids, activity.segmentID)
	}
	rows, err := tx.Query(ctx, `
        select k.id::text, f.source_path
        from project_translation_keys k
        join repository_source_files f on f.id = k.repository_source_file_id
            and f.organization_id = k.organization_id and f.project_id = k.project_id
        where k.organization_id = $1 and k.id = any($2::uuid[])`, organizationID, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	paths := map[string]string{}
	for rows.Next() {
		var id, path string
		if err := rows.Scan(&id, &path); err != nil {
			return err
		}
		paths[id] = path
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range activities {
		if path, ok := paths[activities[i].segmentID]; ok && path != "" {
			activities[i].sourcePath = path
		}
	}
	return nil
}
