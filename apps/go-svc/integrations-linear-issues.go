package main

import (
	"context"
	"log/slog"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// linearClaimTTL is how long a finding stays claimed when go-svc stops before Linear answers.
const linearClaimTTL = 10 * time.Minute

// linearQaFindingIssueSQL finds the Linear issue of the finding in alias f. Every scan writes new
// findings, so the issue of an earlier scan's finding counts too: for the same string, language
// and check, with the same message or guideline, while no scan has found it fixed. The identifier
// is null while the issue is being created.
const linearQaFindingIssueSQL = `
        select l.identifier, l.url, l.finding_id
        from issue_tracker_links l
        join translation_qa_findings sent on sent.id = l.finding_id
        where l.tracker = 'linear' and l.organization_id = f.organization_id and l.project_id = f.project_id
          and (l.finding_id = f.id or (
            l.translation_key_id = f.translation_key_id and l.target_locale = f.target_locale
            and l.check_type = f.check_type and sent.run_id <> f.run_id and sent.status <> 'resolved'
            and (sent.message = f.message or sent.passage_id = f.passage_id)))
        order by l.finding_id = f.id desc, l.created_at desc
        limit 1`

// linearFindingClaims splits findings by whether they may be sent to Linear now.
type linearFindingClaims struct {
	findings    []linearQaFinding
	alreadySent []linearCreatedIssue
	// busy counts findings that another request is sending.
	busy int
}

func linearIssueReference(identifier, url *string) map[string]any {
	if identifier == nil || url == nil {
		return nil
	}
	return map[string]any{"identifier": *identifier, "url": *url}
}

func linearFindingIssuesAnswer(created, alreadySent []linearCreatedIssue, failed, skipped int) map[string]any {
	if created == nil {
		created = []linearCreatedIssue{}
	}
	if alreadySent == nil {
		alreadySent = []linearCreatedIssue{}
	}
	return map[string]any{"issues": created, "alreadySent": alreadySent, "failedCount": failed, "skippedCount": skipped}
}

// lockLinearClaims makes other requests to claim in these projects wait until tx ends, and drops
// claims that were never settled. Findings of two scans can be the same problem, and a query can
// be about a finding, which no unique index covers. Sort projectIDs, so that two requests never
// wait for each other.
func lockLinearClaims(ctx context.Context, tx pgx.Tx, projectIDs []string) error {
	for _, projectID := range projectIDs {
		if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended('issue_tracker_links:linear:' || $1, 0))`, projectID); err != nil {
			return err
		}
	}
	_, err := tx.Exec(ctx, `
        delete from issue_tracker_links
        where tracker = 'linear' and project_id = any($1) and identifier is null and created_at < now() - make_interval(secs => $2)`,
		projectIDs, linearClaimTTL.Seconds())
	return err
}

// claimLinearQaFindings reserves the findings without a Linear issue, so that two people who send
// the same finding make one issue.
func (api *pipesAPI) claimLinearQaFindings(ctx context.Context, actor pipesActor, findings []linearQaFinding) (linearFindingClaims, error) {
	claims := linearFindingClaims{}
	ids := make([]string, 0, len(findings))
	projectIDs := []string{}
	for _, finding := range findings {
		ids = append(ids, finding.id)
		projectIDs = append(projectIDs, finding.projectID)
	}
	slices.Sort(projectIDs)
	projectIDs = slices.Compact(projectIDs)

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return claims, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := lockLinearClaims(ctx, tx, projectIDs); err != nil {
		return claims, err
	}

	type sentIssue struct{ identifier, url *string }
	sent := map[string]sentIssue{}
	rows, err := tx.Query(ctx, `
        select f.id, linear.identifier, linear.url
        from translation_qa_findings f
        join lateral (`+linearQaFindingIssueSQL+`) linear on true
        where f.organization_id = $1 and f.id = any($2::uuid[])`, actor.organizationID, ids)
	if err != nil {
		return claims, err
	}
	for rows.Next() {
		var id string
		var issue sentIssue
		if err := rows.Scan(&id, &issue.identifier, &issue.url); err != nil {
			rows.Close()
			return claims, err
		}
		sent[id] = issue
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return claims, err
	}

	claimedIDs := []string{}
	for _, finding := range findings {
		issue, ok := sent[finding.id]
		switch {
		case !ok:
			claims.findings = append(claims.findings, finding)
			claimedIDs = append(claimedIDs, finding.id)
		case issue.identifier != nil && issue.url != nil:
			claims.alreadySent = append(claims.alreadySent, linearCreatedIssue{FindingID: finding.id, Identifier: *issue.identifier, URL: *issue.url})
		default:
			claims.busy++
		}
	}
	if _, err := tx.Exec(ctx, `
        insert into issue_tracker_links
            (tracker, organization_id, project_id, finding_id, translation_key_id, target_locale, check_type, created_by_user_id)
        select 'linear', f.organization_id, f.project_id, f.id, f.translation_key_id, f.target_locale, f.check_type, $2
        from translation_qa_findings f where f.id = any($1::uuid[])`, claimedIDs, actor.userID); err != nil {
		return claims, err
	}
	return claims, tx.Commit(ctx)
}

// linearClaimOf names the column that holds what a claim is for.
type linearClaimOf string

const (
	linearClaimOfFinding linearClaimOf = "finding_id"
	linearClaimOfQuery   linearClaimOf = "query_id"
)

// settleLinearClaim saves the issue of a finding or query, or frees it when Linear made none.
func (api *pipesAPI) settleLinearClaim(ctx context.Context, of linearClaimOf, id string, issue *linearCreatedIssue) {
	var err error
	if issue == nil {
		_, err = api.pool.Exec(ctx, `delete from issue_tracker_links where tracker = 'linear' and `+string(of)+` = $1 and identifier is null`, id)
	} else {
		_, err = api.pool.Exec(ctx, `update issue_tracker_links set identifier = $2, url = $3 where tracker = 'linear' and `+string(of)+` = $1`,
			id, issue.Identifier, issue.URL)
	}
	if err != nil {
		slog.ErrorContext(ctx, "saving a linear issue failed", string(of), id, "error", err)
	}
}
