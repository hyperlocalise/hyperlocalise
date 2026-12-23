package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type feedCursor struct {
	createdAt string
	// after is createdAt as a time, for the query: Postgres refuses offsets that Go accepts.
	after    time.Time
	sortRank int
	id       string
	issueID  string
}

func parseFeedCursor(raw string) (feedCursor, bool) {
	parts := strings.Split(raw, "|")
	if len(parts) != 3 && len(parts) != 4 {
		return feedCursor{}, false
	}
	createdAt := parts[0]
	after, ok := parseFeedCursorTime(createdAt)
	if !ok {
		return feedCursor{}, false
	}
	if parts[1] != "0" && parts[1] != "1" {
		return feedCursor{}, false
	}
	sortRank, _ := strconv.Atoi(parts[1])
	id := parts[2]
	if !isLegacyIssueUUID(id) {
		return feedCursor{}, false
	}
	cursor := feedCursor{createdAt: createdAt, after: after, sortRank: sortRank, id: id}
	if len(parts) == 4 {
		if !isLegacyIssueUUID(parts[3]) {
			return feedCursor{}, false
		}
		cursor.issueID = parts[3]
	}
	return cursor, true
}

// feedCursorTimeLayouts are Postgres timestamptz::text, whose offset has minutes only when it
// needs them, and RFC3339. Both parse with or without a fraction of a second.
var feedCursorTimeLayouts = []string{"2006-01-02 15:04:05Z07", "2006-01-02 15:04:05Z07:00", time.RFC3339}

func parseFeedCursorTime(value string) (time.Time, bool) {
	for _, layout := range feedCursorTimeLayouts {
		if parsed, err := time.Parse(layout, value); err == nil {
			return parsed, true
		}
	}
	return time.Time{}, false
}

func encodeFeedCursor(c feedCursor) string {
	cursor := c.createdAt + "|" + strconv.Itoa(c.sortRank) + "|" + c.id
	if c.issueID != "" {
		return cursor + "|" + c.issueID
	}
	return cursor
}

func (api *issueSheetAPI) listFeed(ctx context.Context, actor issueSheetActor, project issueSheetProject, issueRef string, r *http.Request) (any, int, error) {
	issueID, err := api.resolveIssueID(ctx, actor.organizationID, project.ID, issueRef)
	if err != nil {
		return nil, 0, err
	}

	limit := 100
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		n, parseErr := strconv.Atoi(raw)
		if parseErr != nil || n < 1 || n > 100 {
			return nil, 0, issueSheetFailure(400, "invalid_issue_sheet_feed_query", "Invalid feed query")
		}
		limit = n
	}
	mode := strings.TrimSpace(r.URL.Query().Get("mode"))
	if mode == "" {
		mode = "all"
	}
	if mode != "all" && mode != "comments" {
		return nil, 0, issueSheetFailure(400, "invalid_issue_sheet_feed_query", "Invalid feed query")
	}
	commentsOnly := mode == "comments"

	var cursor *feedCursor
	if raw := strings.TrimSpace(r.URL.Query().Get("cursor")); raw != "" {
		parsed, ok := parseFeedCursor(raw)
		if !ok {
			return nil, 0, issueSheetFailure(400, "invalid_issue_sheet_feed_cursor", "Invalid feed cursor")
		}
		if parsed.issueID != "" && parsed.issueID != issueID {
			return nil, 0, issueSheetFailure(400, "invalid_issue_sheet_feed_cursor", "Invalid feed cursor")
		}
		if commentsOnly && (parsed.sortRank != 1 || parsed.issueID == "") {
			return nil, 0, issueSheetFailure(400, "invalid_issue_sheet_feed_cursor", "Invalid feed cursor")
		}
		cursor = &parsed
	}

	total, err := api.countFeedItems(ctx, actor.organizationID, project.ID, issueID, commentsOnly)
	if err != nil {
		return nil, 0, err
	}

	pageRows, err := api.queryFeedPage(ctx, actor.organizationID, project.ID, issueID, commentsOnly, cursor, limit+1)
	if err != nil {
		return nil, 0, err
	}
	hasMore := len(pageRows) > limit
	if hasMore {
		pageRows = pageRows[:limit]
	}

	activityIDs := []string{}
	rootCommentIDs := []string{}
	for _, row := range pageRows {
		if row.kind == "activity" {
			activityIDs = append(activityIDs, row.id)
		} else {
			rootCommentIDs = append(rootCommentIDs, row.id)
		}
	}

	activitiesByID, err := api.loadFeedActivities(ctx, project.ID, activityIDs)
	if err != nil {
		return nil, 0, err
	}
	threadsByID, err := api.loadFeedCommentThreads(ctx, actor, project.ID, issueID, rootCommentIDs)
	if err != nil {
		return nil, 0, err
	}

	items := make([]map[string]any, 0, len(pageRows))
	for _, row := range pageRows {
		if row.kind == "activity" {
			if activity, ok := activitiesByID[row.id]; ok {
				items = append(items, map[string]any{"kind": "activity", "activity": activity})
			}
			continue
		}
		if thread, ok := threadsByID[row.id]; ok {
			items = append(items, thread)
		}
	}

	var nextCursor any
	if hasMore && len(pageRows) > 0 {
		last := pageRows[len(pageRows)-1]
		encoded := encodeFeedCursor(feedCursor{
			createdAt: last.createdAtCursor,
			sortRank:  last.sortRank,
			id:        last.id,
			issueID: func() string {
				if commentsOnly {
					return issueID
				}
				return ""
			}(),
		})
		nextCursor = encoded
	}

	return map[string]any{
		"items":      items,
		"total":      total,
		"nextCursor": nextCursor,
	}, 200, nil
}

type feedPageRow struct {
	id              string
	kind            string
	createdAtCursor string
	sortRank        int
}

func (api *issueSheetAPI) countFeedItems(ctx context.Context, organizationID, projectID, issueID string, commentsOnly bool) (int, error) {
	var total int
	if commentsOnly {
		err := api.pool.QueryRow(ctx, `
            select count(*)::int
            from issue_sheet_comments
            where organization_id = $1 and project_id = $2 and issue_id = $3 and depth = 0`,
			organizationID, projectID, issueID).Scan(&total)
		return total, err
	}
	err := api.pool.QueryRow(ctx, `
        select (
            (select count(*)::int from issue_sheet_activities
             where organization_id = $1 and project_id = $2 and issue_id = $3)
          + (select count(*)::int from issue_sheet_comments
             where organization_id = $1 and project_id = $2 and issue_id = $3 and depth = 0)
        )::int`, organizationID, projectID, issueID).Scan(&total)
	return total, err
}

func (api *issueSheetAPI) queryFeedPage(
	ctx context.Context,
	organizationID, projectID, issueID string,
	commentsOnly bool,
	cursor *feedCursor,
	limit int,
) ([]feedPageRow, error) {
	args := []any{organizationID, projectID, issueID}
	kindFilter := ""
	if commentsOnly {
		kindFilter = ` and feed.kind = 'comment_thread'`
	}
	cursorFilter := ""
	if cursor != nil {
		args = append(args, cursor.after, cursor.sortRank, cursor.id)
		cursorFilter = ` and (feed.created_at, feed.sort_rank, feed.id) > ($4::timestamptz, $5, $6::uuid)`
	}
	args = append(args, limit)
	limitParam := len(args)

	rows, err := api.pool.Query(ctx, `
        select feed.id::text, feed.kind, feed.created_at_cursor, feed.sort_rank
        from (
            select a.id,
                   'activity'::text as kind,
                   a.created_at,
                   a.created_at::text as created_at_cursor,
                   case when a.type = 'issue_created' then 0 else 1 end as sort_rank
            from issue_sheet_activities a
            where a.organization_id = $1 and a.project_id = $2 and a.issue_id = $3

            union all

            select c.id,
                   'comment_thread'::text as kind,
                   c.created_at,
                   c.created_at::text as created_at_cursor,
                   1 as sort_rank
            from issue_sheet_comments c
            where c.organization_id = $1 and c.project_id = $2 and c.issue_id = $3 and c.depth = 0
        ) as feed
        where true`+kindFilter+cursorFilter+`
        order by feed.created_at asc, feed.sort_rank asc, feed.id asc
        limit $`+strconv.Itoa(limitParam), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []feedPageRow{}
	for rows.Next() {
		var row feedPageRow
		if err := rows.Scan(&row.id, &row.kind, &row.createdAtCursor, &row.sortRank); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (api *issueSheetAPI) loadFeedActivities(ctx context.Context, projectID string, ids []string) (map[string]map[string]any, error) {
	out := map[string]map[string]any{}
	if len(ids) == 0 {
		return out, nil
	}

	type activityRow struct {
		id        string
		typ       string
		payload   map[string]any
		actorID   *string
		createdAt time.Time
	}
	rows, err := api.pool.Query(ctx, `
        select a.id, a.type, a.payload, a.actor_user_id, a.created_at
        from issue_sheet_activities a
        where a.id = any($1::uuid[])`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	rawRows := []activityRow{}
	userIDs := map[string]struct{}{}
	relatedIssueIDs := map[string]struct{}{}
	for rows.Next() {
		var row activityRow
		var payloadRaw []byte
		if err := rows.Scan(&row.id, &row.typ, &payloadRaw, &row.actorID, &row.createdAt); err != nil {
			return nil, err
		}
		row.payload = map[string]any{}
		if len(payloadRaw) > 0 && string(payloadRaw) != "null" {
			_ = json.Unmarshal(payloadRaw, &row.payload)
		}
		if row.actorID != nil {
			userIDs[*row.actorID] = struct{}{}
		}
		switch row.typ {
		case "assignee_changed":
			if previous, ok := row.payload["previousAssigneeUserId"].(string); ok && previous != "" {
				userIDs[previous] = struct{}{}
			}
			if next, ok := row.payload["nextAssigneeUserId"].(string); ok && next != "" {
				userIDs[next] = struct{}{}
			}
		case "relationship_added", "relationship_removed":
			if relatedID, ok := row.payload["relatedIssueId"].(string); ok && relatedID != "" {
				relatedIssueIDs[relatedID] = struct{}{}
			}
		}
		rawRows = append(rawRows, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	usersByID, err := api.loadActivityUsers(ctx, keysOf(userIDs))
	if err != nil {
		return nil, err
	}
	relatedTitles, err := api.loadRelatedIssueTitles(ctx, projectID, keysOf(relatedIssueIDs))
	if err != nil {
		return nil, err
	}

	for _, row := range rawRows {
		actor := mapActivityUser(row.actorID, usersByID)
		createdAt := formatIssueSheetTime(row.createdAt)
		switch row.typ {
		case "issue_created":
			out[row.id] = map[string]any{
				"id": row.id, "type": row.typ, "actor": actor, "createdAt": createdAt,
			}
		case "status_changed":
			previousStatus, _ := row.payload["previousStatus"].(string)
			nextStatus, _ := row.payload["nextStatus"].(string)
			if previousStatus == "" || nextStatus == "" {
				continue
			}
			out[row.id] = map[string]any{
				"id": row.id, "type": row.typ, "actor": actor, "createdAt": createdAt,
				"previousStatus": previousStatus, "nextStatus": nextStatus,
			}
		case "issue_type_changed":
			previousType, _ := row.payload["previousIssueType"].(string)
			nextType, _ := row.payload["nextIssueType"].(string)
			if previousType == "" || nextType == "" {
				continue
			}
			out[row.id] = map[string]any{
				"id": row.id, "type": row.typ, "actor": actor, "createdAt": createdAt,
				"previousIssueType": previousType, "nextIssueType": nextType,
			}
		case "priority_changed":
			nextPriority, _ := row.payload["nextPriority"].(string)
			if nextPriority == "" {
				continue
			}
			var previousPriority any
			if value, ok := row.payload["previousPriority"].(string); ok {
				previousPriority = value
			}
			out[row.id] = map[string]any{
				"id": row.id, "type": row.typ, "actor": actor, "createdAt": createdAt,
				"previousPriority": previousPriority, "nextPriority": nextPriority,
			}
		case "relationship_added", "relationship_removed":
			relatedIssueID, _ := row.payload["relatedIssueId"].(string)
			relationshipKind, _ := row.payload["kind"].(string)
			if relatedIssueID == "" || relationshipKind == "" {
				continue
			}
			var title any
			if value, ok := relatedTitles[relatedIssueID]; ok {
				title = value
			}
			out[row.id] = map[string]any{
				"id": row.id, "type": row.typ, "actor": actor, "createdAt": createdAt,
				"relationshipKind": relationshipKind,
				"relatedIssue": map[string]any{
					"issueId": relatedIssueID,
					"title":   title,
				},
			}
		case "assignee_changed":
			var previousID, nextID *string
			if value, ok := row.payload["previousAssigneeUserId"].(string); ok && value != "" {
				previousID = &value
			}
			if value, ok := row.payload["nextAssigneeUserId"].(string); ok && value != "" {
				nextID = &value
			}
			out[row.id] = map[string]any{
				"id": row.id, "type": row.typ, "actor": actor, "createdAt": createdAt,
				"previousAssignee": mapActivityUser(previousID, usersByID),
				"nextAssignee":     mapActivityUser(nextID, usersByID),
			}
		}
	}
	return out, nil
}

func keysOf(set map[string]struct{}) []string {
	out := make([]string, 0, len(set))
	for key := range set {
		out = append(out, key)
	}
	return out
}

func mapActivityUser(userID *string, usersByID map[string]map[string]any) any {
	if userID == nil || *userID == "" {
		return nil
	}
	if user, ok := usersByID[*userID]; ok {
		return user
	}
	return map[string]any{
		"userId":      *userID,
		"displayName": "Unknown",
		"email":       nil,
		"avatarUrl":   nil,
	}
}

func (api *issueSheetAPI) loadActivityUsers(ctx context.Context, ids []string) (map[string]map[string]any, error) {
	out := map[string]map[string]any{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := api.pool.Query(ctx, `
        select id, first_name, last_name, email, avatar_url
        from users where id = any($1::uuid[])`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var first, last, email, avatar *string
		if err := rows.Scan(&id, &first, &last, &email, &avatar); err != nil {
			return nil, err
		}
		display := strings.TrimSpace(stringFromPtr(first) + " " + stringFromPtr(last))
		if display == "" {
			display = stringFromPtr(email)
		}
		if display == "" {
			display = "Unknown"
		}
		out[id] = map[string]any{
			"userId":      id,
			"displayName": display,
			"email":       email,
			"avatarUrl":   avatar,
		}
	}
	return out, rows.Err()
}

func (api *issueSheetAPI) loadRelatedIssueTitles(ctx context.Context, projectID string, ids []string) (map[string]string, error) {
	out := map[string]string{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := api.pool.Query(ctx, `
        select id, title from issue_sheet_issues
        where project_id = $1 and id = any($2::uuid[])`, projectID, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, title string
		if err := rows.Scan(&id, &title); err != nil {
			return nil, err
		}
		out[id] = title
	}
	return out, rows.Err()
}

func (api *issueSheetAPI) loadFeedCommentThreads(
	ctx context.Context,
	actor issueSheetActor,
	projectID, issueID string,
	rootIDs []string,
) (map[string]map[string]any, error) {
	out := map[string]map[string]any{}
	if len(rootIDs) == 0 {
		return out, nil
	}

	roots := map[string]map[string]any{}
	rootPaths := map[string]string{}
	rows, err := api.pool.Query(ctx, `
        select c.id, c.organization_id, c.project_id, c.issue_id, c.parent_id, c.path, c.depth,
               c.body, c.author_user_id, c.author_kind, c.mentioned_user_ids, c.mentioned_issue_ids,
               c.created_at, c.updated_at, u.first_name, u.last_name, u.email, u.avatar_url
        from issue_sheet_comments c
        left join users u on u.id = c.author_user_id
        where c.id = any($1::uuid[])`, rootIDs)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		comment, path, scanErr := scanFeedComment(rows, actor)
		if scanErr != nil {
			rows.Close()
			return nil, scanErr
		}
		roots[comment["id"].(string)] = comment
		rootPaths[comment["id"].(string)] = path
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}

	repliesByRoot := map[string][]map[string]any{}
	if len(roots) > 0 {
		likeArgs := make([]any, 0, len(roots)+3)
		likeArgs = append(likeArgs, actor.organizationID, projectID, issueID)
		likeClauses := make([]string, 0, len(roots))
		for _, path := range rootPaths {
			likeArgs = append(likeArgs, path+".%")
			likeClauses = append(likeClauses, "c.path like $"+strconv.Itoa(len(likeArgs)))
		}
		replyRows, replyErr := api.pool.Query(ctx, `
            select c.id, c.organization_id, c.project_id, c.issue_id, c.parent_id, c.path, c.depth,
                   c.body, c.author_user_id, c.author_kind, c.mentioned_user_ids, c.mentioned_issue_ids,
                   c.created_at, c.updated_at, u.first_name, u.last_name, u.email, u.avatar_url
            from issue_sheet_comments c
            left join users u on u.id = c.author_user_id
            where c.organization_id = $1 and c.project_id = $2 and c.issue_id = $3
              and c.depth > 0 and (`+strings.Join(likeClauses, " or ")+`)
            order by c.created_at asc, c.id asc`, likeArgs...)
		if replyErr != nil {
			return nil, replyErr
		}
		for replyRows.Next() {
			comment, path, scanErr := scanFeedComment(replyRows, actor)
			if scanErr != nil {
				replyRows.Close()
				return nil, scanErr
			}
			for rootID, rootPath := range rootPaths {
				if strings.HasPrefix(path, rootPath+".") {
					repliesByRoot[rootID] = append(repliesByRoot[rootID], comment)
					break
				}
			}
		}
		err = replyRows.Err()
		replyRows.Close()
		if err != nil {
			return nil, err
		}
	}

	comments := make([]map[string]any, 0, len(roots))
	for rootID, root := range roots {
		comments = append(append(comments, root), repliesByRoot[rootID]...)
	}
	if err := api.attachAgentReplies(ctx, comments); err != nil {
		return nil, err
	}

	for _, rootID := range rootIDs {
		root, ok := roots[rootID]
		if !ok {
			continue
		}
		replies := repliesByRoot[rootID]
		if replies == nil {
			replies = []map[string]any{}
		}
		out[rootID] = map[string]any{
			"kind":    "comment_thread",
			"root":    root,
			"replies": replies,
		}
	}
	return out, nil
}

func scanFeedComment(rows interface {
	Scan(dest ...any) error
}, actor issueSheetActor,
) (map[string]any, string, error) {
	var (
		id, organizationID, projectID, issueID, path, body string
		authorKind                                         string
		parentID, authorUserID                             *string
		depth                                              int
		mentionedUsersRaw, mentionedIssuesRaw              []byte
		createdAt, updatedAt                               time.Time
		firstName, lastName, email, avatarURL              *string
	)
	if err := rows.Scan(
		&id, &organizationID, &projectID, &issueID, &parentID, &path, &depth,
		&body, &authorUserID, &authorKind, &mentionedUsersRaw, &mentionedIssuesRaw,
		&createdAt, &updatedAt, &firstName, &lastName, &email, &avatarURL,
	); err != nil {
		return nil, "", err
	}
	return mapCommentRow(
		actor, id, organizationID, projectID, issueID, parentID, path, depth, body, authorUserID, authorKind,
		mentionedUsersRaw, mentionedIssuesRaw, createdAt, updatedAt, firstName, lastName, email, avatarURL,
	), path, nil
}
