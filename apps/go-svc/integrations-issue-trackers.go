package main

import (
	"context"
	"log/slog"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/sync/errgroup"
)

const (
	// issueClaimTTL is how long a finding stays claimed when go-svc stops before the tracker answers.
	issueClaimTTL         = 10 * time.Minute
	issueConcurrency      = 3
	issueTitleMax         = 200
	issueTextMax          = 2000
	trackerFindingsPerRun = 25
)

// issueTracker is a service that findings and queries are sent to. Its slug is issue_tracker_links'
// tracker and starts its error codes.
type issueTracker struct{ slug, name string }

type trackerIssue struct {
	Identifier string `json:"identifier"`
	URL        string `json:"url"`
}

type trackerFindingIssue struct {
	FindingID string `json:"findingId"`
	trackerIssue
}

type trackerQaFinding struct {
	id, projectID, projectName, key, targetLocale, checkType, severity, message, sourceText, targetText string
	sourcePath                                                                                          *string
}

// issueCreator makes one issue. prepareIssueCreator checks first that the person can make them,
// before anything is claimed.
type (
	issueCreator        func(ctx context.Context, draft issueDraft) (*trackerIssue, error)
	prepareIssueCreator func(ctx context.Context) (issueCreator, error)
)

// trackerFindingIssueSQL finds the tracker's issue of the finding in alias f. Every scan writes new
// findings, so the issue of an earlier scan's finding counts too: for the same string, language
// and check, with the same message or guideline, while no scan has found it fixed. The identifier
// is null while the issue is being created.
func trackerFindingIssueSQL(tracker issueTracker) string {
	return `
        select l.identifier, l.url, l.finding_id
        from issue_tracker_links l
        join translation_qa_findings sent on sent.id = l.finding_id
        where l.tracker = '` + tracker.slug + `' and l.organization_id = f.organization_id and l.project_id = f.project_id
          and (l.finding_id = f.id or (
            l.translation_key_id = f.translation_key_id and l.target_locale = f.target_locale
            and l.check_type = f.check_type and sent.run_id <> f.run_id and sent.status <> 'resolved'
            and (sent.message = f.message or sent.passage_id = f.passage_id)))
        order by l.finding_id = f.id desc, l.created_at desc
        limit 1`
}

// findingClaims splits findings by whether they may be sent now.
type findingClaims struct {
	findings    []trackerQaFinding
	alreadySent []trackerFindingIssue
	// busy counts findings that another request is sending.
	busy int
}

func trackerIssueReference(identifier, url *string) *trackerIssue {
	if identifier == nil || url == nil {
		return nil
	}
	return &trackerIssue{Identifier: *identifier, URL: *url}
}

func findingIssuesAnswer(created, alreadySent []trackerFindingIssue, failed, skipped int) map[string]any {
	if created == nil {
		created = []trackerFindingIssue{}
	}
	if alreadySent == nil {
		alreadySent = []trackerFindingIssue{}
	}
	return map[string]any{"issues": created, "alreadySent": alreadySent, "failedCount": failed, "skippedCount": skipped}
}

// lockIssueClaims makes other requests to claim in these projects wait until tx ends, and drops
// claims that were never settled. Findings of two scans can be the same problem, and a query can
// be about a finding, which no unique index covers. Sort projectIDs, so that two requests never
// wait for each other.
func lockIssueClaims(ctx context.Context, tx pgx.Tx, tracker issueTracker, projectIDs []string) error {
	for _, projectID := range projectIDs {
		if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended('issue_tracker_links:' || $1 || ':' || $2, 0))`, tracker.slug, projectID); err != nil {
			return err
		}
	}
	_, err := tx.Exec(ctx, `
        delete from issue_tracker_links
        where tracker = $3 and project_id = any($1) and identifier is null and created_at < now() - make_interval(secs => $2)`,
		projectIDs, issueClaimTTL.Seconds(), tracker.slug)
	return err
}

// claimQaFindings reserves the findings that have no issue in the tracker, so that two people who send
// the same finding make one issue.
func (api *pipesAPI) claimQaFindings(ctx context.Context, actor pipesActor, tracker issueTracker, findings []trackerQaFinding) (findingClaims, error) {
	claims := findingClaims{}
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
	if err := lockIssueClaims(ctx, tx, tracker, projectIDs); err != nil {
		return claims, err
	}

	type sentIssue struct{ identifier, url *string }
	sent := map[string]sentIssue{}
	rows, err := tx.Query(ctx, `
        select f.id, sent.identifier, sent.url
        from translation_qa_findings f
        join lateral (`+trackerFindingIssueSQL(tracker)+`) sent on true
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
			claims.alreadySent = append(claims.alreadySent, trackerFindingIssue{finding.id, trackerIssue{*issue.identifier, *issue.url}})
		default:
			claims.busy++
		}
	}
	if _, err := tx.Exec(ctx, `
        insert into issue_tracker_links
            (tracker, organization_id, project_id, finding_id, translation_key_id, target_locale, check_type, created_by_user_id)
        select $3, f.organization_id, f.project_id, f.id, f.translation_key_id, f.target_locale, f.check_type, $2
        from translation_qa_findings f where f.id = any($1::uuid[])`, claimedIDs, actor.userID, tracker.slug); err != nil {
		return claims, err
	}
	return claims, tx.Commit(ctx)
}

// issueClaimOf names the column that holds what a claim is for.
type issueClaimOf string

const (
	issueClaimOfFinding issueClaimOf = "finding_id"
	issueClaimOfQuery   issueClaimOf = "query_id"
)

// settleIssueClaim saves the issue of a finding or query, or frees it when the tracker made none.
func (api *pipesAPI) settleIssueClaim(ctx context.Context, tracker issueTracker, of issueClaimOf, id string, issue *trackerIssue) {
	var err error
	if issue == nil {
		_, err = api.pool.Exec(ctx, `delete from issue_tracker_links where tracker = $2 and `+string(of)+` = $1 and identifier is null`, id, tracker.slug)
	} else {
		_, err = api.pool.Exec(ctx, `update issue_tracker_links set identifier = $2, url = $3 where tracker = $4 and `+string(of)+` = $1`,
			id, issue.Identifier, issue.URL, tracker.slug)
	}
	if err != nil {
		slog.ErrorContext(ctx, "saving an issue failed", "tracker", tracker.slug, string(of), id, "error", err)
	}
}

func validTrackerFindingIDs(ids []string) bool {
	if len(ids) == 0 || len(ids) > trackerFindingsPerRun {
		return false
	}
	for _, id := range ids {
		if !isUUID36(id) {
			return false
		}
	}
	return true
}

// fileQaFindings files one issue per open finding the person can reach. A finding that has an issue
// keeps it, and one that fails does not stop the others.
func (api *pipesAPI) fileQaFindings(r *http.Request, actor pipesActor, tracker issueTracker, findingIDs []string, prepare prepareIssueCreator) (any, int, error) {
	ctx := r.Context()
	findings, err := api.loadTrackerQaFindings(ctx, actor, findingIDs)
	if err != nil {
		return nil, 0, err
	}
	if len(findings) == 0 {
		return nil, 0, pipesFailure(http.StatusBadRequest, tracker.slug+"_findings_unavailable", "None of these findings are open in a project you can access.")
	}
	create, err := prepare(ctx)
	if err != nil {
		return nil, 0, err
	}

	claims, err := api.claimQaFindings(ctx, actor, tracker, findings)
	if err != nil {
		return nil, 0, err
	}
	skipped := len(findingIDs) - len(findings) + claims.busy
	if len(claims.findings) == 0 {
		if len(claims.alreadySent) == 0 {
			return nil, 0, pipesFailure(http.StatusConflict, tracker.slug+"_issues_in_progress", "These findings are being sent to "+tracker.name+" right now.")
		}
		return findingIssuesAnswer(nil, claims.alreadySent, 0, skipped), http.StatusOK, nil
	}
	findings = claims.findings
	// The tracker may already have made an issue when the person closes the page, so its number is
	// still saved.
	ctx = context.WithoutCancel(ctx)

	results := make([]*trackerIssue, len(findings))
	failures := make([]error, len(findings))
	var group errgroup.Group
	group.SetLimit(issueConcurrency)
	for i, finding := range findings {
		group.Go(func() error {
			page := projectPageURL(r.PathValue("organizationSlug"), finding.projectID, "/qa")
			results[i], failures[i] = create(ctx, draftQaFindingIssue(finding, page))
			api.settleIssueClaim(ctx, tracker, issueClaimOfFinding, finding.id, results[i])
			return nil
		})
	}
	_ = group.Wait()

	created := []trackerFindingIssue{}
	var firstFailure error
	failed := 0
	for i, finding := range findings {
		if failures[i] == nil {
			created = append(created, trackerFindingIssue{finding.id, *results[i]})
			continue
		}
		failed++
		if firstFailure == nil {
			firstFailure = failures[i]
		}
	}
	slog.InfoContext(ctx, "issues created from qa findings",
		"tracker", tracker.slug, "organization_id", actor.organizationID, "created", len(created), "failed", failed, "skipped", skipped, "already_sent", len(claims.alreadySent))
	if len(created) == 0 {
		return nil, 0, firstFailure
	}
	return findingIssuesAnswer(created, claims.alreadySent, failed, skipped), http.StatusCreated, nil
}

// loadTrackerQaFindings returns the open findings among ids in projects the person's teams reach,
// in the languages they read there.
func (api *pipesAPI) loadTrackerQaFindings(ctx context.Context, actor pipesActor, ids []string) ([]trackerQaFinding, error) {
	orgWide := workspaceActor{role: actor.role}.orgWideProjectAccess()
	rows, err := api.pool.Query(ctx, `
        select f.id, f.project_id, p.name, f.source_path, f.key, f.target_locale, f.check_type,
               f.severity, f.message, f.source_text, f.target_text
        from translation_qa_findings f join projects p on p.id = f.project_id
        where f.id = any($1::uuid[]) and f.organization_id = $2 and f.status = 'open'
          and p.organization_id = $2 and `+formatQaProjectTeamAccessSQL(3, 4, 2)+`
          and ($3 or `+linkedProjectLocaleSQL(2, 4, "f.target_locale")+`)`,
		ids, actor.organizationID, orgWide, actor.userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	findings := []trackerQaFinding{}
	for rows.Next() {
		var f trackerQaFinding
		if err := rows.Scan(&f.id, &f.projectID, &f.projectName, &f.sourcePath, &f.key, &f.targetLocale, &f.checkType,
			&f.severity, &f.message, &f.sourceText, &f.targetText); err != nil {
			return nil, err
		}
		findings = append(findings, f)
	}
	return findings, rows.Err()
}
