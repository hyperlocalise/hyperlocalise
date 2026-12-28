package queries

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/querylog"
	"github.com/jackc/pgx/v5"
)

// The kinds of author a reply can have.
const (
	AuthorUser  = "user"
	AuthorAgent = "agent"
)

// NewReply is a reply to post on a query.
type NewReply struct {
	// ID is the id a client chose, or empty for a new one.
	ID   string
	Body string
	// ParentID is the reply this one answers, or empty.
	ParentID                            string
	MentionedUserIDs, MentionedQueryIDs []string
	// Also, when set, saves more with the reply, in its transaction.
	Also func(ctx context.Context, tx pgx.Tx, replyID string) error
}

// AddReply posts a reply, and tells the people it mentions and those who watch the query. Anyone
// who can open the query may reply.
func (r Rules) AddReply(ctx context.Context, actor Actor, projectID, queryID string, reply NewReply) (string, error) {
	if strings.TrimSpace(reply.Body) == "" {
		return "", invalidReply()
	}
	mentioned := UniqueIDs(reply.MentionedUserIDs)
	var id string
	err := pgx.BeginFunc(ctx, r.Pool, func(tx pgx.Tx) error {
		var err error
		if id, err = insertReply(ctx, tx, actor, projectID, queryID, reply, mentioned); err != nil {
			return err
		}
		if err := subscribe(ctx, tx, actor.OrganizationID, projectID, queryID, actor.UserID); err != nil {
			return err
		}
		if err := subscribeMembers(ctx, tx, actor.OrganizationID, projectID, queryID, mentioned); err != nil {
			return err
		}
		if reply.Also == nil {
			return nil
		}
		return reply.Also(ctx, tx, id)
	})
	if err != nil {
		return "", err
	}
	r.after(ctx, "comment_created", func(ctx context.Context, db contenteditor.DB) error {
		return notifyReply(ctx, db, actor, projectID, queryID, id, reply.Body, mentioned)
	})
	return id, nil
}

func insertReply(ctx context.Context, tx pgx.Tx, actor Actor, projectID, queryID string, reply NewReply, mentioned []string) (string, error) {
	parentPath, depth := "", 0
	var parentID *string
	if reply.ParentID != "" {
		parentID = &reply.ParentID
		err := tx.QueryRow(ctx, `
            select path || '.', depth + 1 from issue_sheet_comments
            where id = $1 and issue_id = $2 and organization_id = $3 and project_id = $4`,
			reply.ParentID, queryID, actor.OrganizationID, projectID).Scan(&parentPath, &depth)
		if errors.Is(err, pgx.ErrNoRows) {
			return "", contenteditor.Failure(400, "parent_not_found", "Parent comment not found")
		}
		if err != nil {
			return "", err
		}
	}
	users, _ := json.Marshal(mentioned)
	queries, _ := json.Marshal(UniqueIDs(reply.MentionedQueryIDs))
	id, err := newID(ctx, tx, "issue_sheet_comments", reply.ID)
	if err != nil {
		return "", err
	}
	if _, err := tx.Exec(ctx, `
        insert into issue_sheet_comments (
            organization_id, project_id, issue_id, parent_id, path, depth,
            author_user_id, body, mentioned_user_ids, mentioned_issue_ids, id
        ) values ($1, $2, $3, $4, 'pending', $5, $6, $7, $8::jsonb, $9::jsonb, $10)`,
		actor.OrganizationID, projectID, queryID, parentID, depth,
		actor.UserID, reply.Body, string(users), string(queries), id); err != nil {
		return "", err
	}
	// The path sorts a thread: when each reply was made, under the one it answers.
	_, err = tx.Exec(ctx, `
        update issue_sheet_comments
        set path = $2 || lpad(((extract(epoch from created_at) * 1000000)::bigint)::text, 20, '0') || '_' || id::text
        where id = $1`, id, parentPath)
	if err != nil {
		return "", err
	}
	return id, actor.changeLog(projectID).Changed(ctx, tx, querylog.Reply, id)
}

// ReplyChange is a new text for a reply, with everyone it now mentions.
type ReplyChange struct {
	Body                                string
	MentionedUserIDs, MentionedQueryIDs []string
}

// EditReply changes a reply, and tells the people it did not mention before. Nobody may put words
// in the agent's mouth; an admin can delete its replies.
func (r Rules) EditReply(ctx context.Context, actor Actor, projectID, queryID, replyID string, change ReplyChange) error {
	if strings.TrimSpace(change.Body) == "" {
		return invalidReply()
	}
	mentioned := UniqueIDs(change.MentionedUserIDs)
	users, _ := json.Marshal(mentioned)
	queries, _ := json.Marshal(UniqueIDs(change.MentionedQueryIDs))
	var before lockedReply
	err := pgx.BeginFunc(ctx, r.Pool, func(tx pgx.Tx) error {
		var err error
		if before, err = lockReply(ctx, tx, actor, projectID, queryID, replyID); err != nil {
			return err
		}
		if before.authorKind == AuthorAgent || !actor.CanChangeReply(before.author) {
			return replyForbidden()
		}
		if _, err := tx.Exec(ctx, `
            update issue_sheet_comments
            set body = $2, mentioned_user_ids = $3::jsonb, mentioned_issue_ids = $4::jsonb, updated_at = now()
            where id = $1`, replyID, change.Body, string(users), string(queries)); err != nil {
			return err
		}
		if err := actor.changeLog(projectID).Changed(ctx, tx, querylog.Reply, replyID); err != nil {
			return err
		}
		return subscribeMembers(ctx, tx, actor.OrganizationID, projectID, queryID, mentioned)
	})
	if err != nil {
		return err
	}
	r.after(ctx, "comment_mentions_added", func(ctx context.Context, db contenteditor.DB) error {
		groups := contenteditor.GroupsMentionedIn(change.Body).Without(contenteditor.GroupsMentionedIn(before.body))
		groupMembers, err := groups.Members(ctx, db, actor.OrganizationID, projectID)
		if err != nil {
			return err
		}
		added := slices.DeleteFunc(append(slices.Clone(mentioned), groupMembers...), func(id string) bool {
			return slices.Contains(before.mentioned, id)
		})
		return notifyMentions(ctx, db, actor, projectID, queryID, replyID, change.Body, added)
	})
	return nil
}

// DeleteReply removes a reply, and the replies to it.
func (r Rules) DeleteReply(ctx context.Context, actor Actor, projectID, queryID, replyID string) error {
	return pgx.BeginFunc(ctx, r.Pool, func(tx pgx.Tx) error {
		reply, err := lockReply(ctx, tx, actor, projectID, queryID, replyID)
		if err != nil {
			return err
		}
		if !actor.CanChangeReply(reply.author) {
			return replyForbidden()
		}
		// The database deletes the replies under it too, and clients must hear of each.
		rows, err := tx.Query(ctx, `
            with recursive thread as (
                select id from issue_sheet_comments where id = $1
                union all
                select c.id from issue_sheet_comments c join thread t on c.parent_id = t.id
            )
            select id::text from thread`, replyID)
		if err != nil {
			return err
		}
		deleted, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `delete from issue_sheet_comments where id = $1`, replyID); err != nil {
			return err
		}
		return actor.changeLog(projectID).Deleted(ctx, tx, querylog.Reply, deleted...)
	})
}

// lockedReply is a reply as it was before a change to it.
type lockedReply struct {
	author, authorKind, body string
	mentioned                []string
}

func lockReply(ctx context.Context, tx pgx.Tx, actor Actor, projectID, queryID, replyID string) (lockedReply, error) {
	var reply lockedReply
	var raw []byte
	err := tx.QueryRow(ctx, `
        select coalesce(author_user_id::text, ''), author_kind, body, mentioned_user_ids from issue_sheet_comments
        where id = $1 and issue_id = $2 and organization_id = $3 and project_id = $4
        for update`, replyID, queryID, actor.OrganizationID, projectID).Scan(&reply.author, &reply.authorKind, &reply.body, &raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return lockedReply{}, contenteditor.Failure(404, "comment_not_found", "Comment not found")
	}
	_ = json.Unmarshal(raw, &reply.mentioned)
	return reply, err
}

func invalidReply() error {
	return contenteditor.Failure(400, "invalid_issue_comment_payload", "Invalid issue comment payload")
}

func replyForbidden() error {
	return contenteditor.Failure(403, "forbidden", "Not allowed to modify this comment")
}

// UniqueIDs trims ids, and drops empty and repeated ones.
func UniqueIDs(ids []string) []string {
	out := make([]string, 0, len(ids))
	seen := make(map[string]struct{}, len(ids))
	for _, id := range ids {
		id = strings.TrimSpace(id)
		if _, repeated := seen[id]; id == "" || repeated {
			continue
		}
		seen[id] = struct{}{}
		out = append(out, id)
	}
	return out
}
