package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"sort"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Automatic matching: the visual context match lambda reads the screenshot, finds where each
// candidate string's text sits, and binds it with an `auto` marker. A relocation run, queued
// when an image is replaced, moves the markers the screenshot already has and flags the ones
// whose text is gone with `missingFromImage`. This mirrors go-svc's Content Editor routes.

const (
	visualContextMatchQueueURLEnv = "VISUAL_CONTEXT_MATCH_QUEUE_URL"
	// screenshotMatchMaxStrings matches go-svc's limit on explicit match candidates.
	screenshotMatchMaxStrings      = 500
	screenshotMatchMaxOverrideDays = 3650
	screenshotMatchActiveIndex     = "project_visual_context_match_processes_active_screenshot"
)

var (
	errScreenshotMatchNotFound       = fmt.Errorf("%w: screenshot match", errResourceNotFound)
	errScreenshotMatchingUnavailable = errors.New("automatic screenshot matching is not configured")
	errScreenshotMatchInProgress     = errors.New("screenshot already has a match in progress")
	errScreenshotMatchScope          = errors.New("invalid screenshot match scope")
)

// screenshotMatchEnqueueTimeout bounds the queue send and its failure update once the request
// context no longer does.
const screenshotMatchEnqueueTimeout = 15 * time.Second

// screenshotMatchQueue hands a match run to the visual context match lambda.
type screenshotMatchQueue interface {
	enqueue(ctx context.Context, processID string) error
}

type sqsScreenshotMatchQueue struct {
	client   *sqs.Client
	queueURL string
}

// newScreenshotMatchQueue returns nil, which disables matching, when the queue is not configured.
func newScreenshotMatchQueue(ctx context.Context) (screenshotMatchQueue, error) {
	queueURL := strings.TrimSpace(os.Getenv(visualContextMatchQueueURLEnv))
	if queueURL == "" {
		return nil, nil
	}
	config, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion(strings.TrimSpace(os.Getenv("AWS_REGION"))))
	if err != nil {
		return nil, fmt.Errorf("load AWS configuration: %w", err)
	}
	return &sqsScreenshotMatchQueue{client: sqs.NewFromConfig(config), queueURL: queueURL}, nil
}

// enqueue sends the message go-svc's visualContextMatchMessage describes.
func (q *sqsScreenshotMatchQueue) enqueue(ctx context.Context, processID string) error {
	body, err := json.Marshal(map[string]any{"schemaVersion": 1, "processId": processID})
	if err != nil {
		return err
	}
	_, err = q.client.SendMessage(ctx, &sqs.SendMessageInput{QueueUrl: aws.String(q.queueURL), MessageBody: aws.String(string(body))})
	return err
}

// screenshotMatch is one automatic match or relocation run.
type screenshotMatch struct {
	ID           string `json:"id"`
	ScreenshotID string `json:"screenshotId"`
	// Status is queued, in_progress, completed or failed.
	Status string `json:"status"`
	// Relocate marks the run an image replacement queued.
	Relocate       bool    `json:"relocate"`
	CheckedStrings *int    `json:"checkedStrings"`
	BoundStrings   *int    `json:"boundStrings"`
	MissingStrings *int    `json:"missingStrings"`
	Error          *string `json:"error"`
	// Markers are the `auto` markers this run placed that nobody has accepted or moved yet.
	Markers     []screenshotMarker `json:"markers"`
	CreatedAt   time.Time          `json:"createdAt"`
	UpdatedAt   time.Time          `json:"updatedAt"`
	CompletedAt *time.Time         `json:"completedAt"`
}

// screenshotMatchCreate scopes the candidates: a source file, or explicit strings, or (with
// neither) every visible string in the project.
type screenshotMatchCreate struct {
	FilePath                     string   `json:"filePath"`
	StringIDs                    []string `json:"stringIds"`
	Keys                         []string `json:"keys"`
	OverrideContextOlderThanDays *int     `json:"overrideContextOlderThanDays"`
}

type screenshotMatchScopeResolved struct {
	sourceFileID *string
	keyIDs       []string
	overrideDays *int
	relocate     bool
}

type screenshotCoverageCounts struct {
	TotalStrings     int `json:"totalStrings"`
	CoveredStrings   int `json:"coveredStrings"`
	PendingStrings   int `json:"pendingStrings"`
	UncoveredStrings int `json:"uncoveredStrings"`
}

type screenshotCoverageFile struct {
	// FilePath is null for strings that belong to no source file.
	FilePath *string `json:"filePath"`
	screenshotCoverageCounts
}

// screenshotCoverage counts a branch's visible strings by screenshot state. Covered strings have
// a manual marker; pending strings have only automatic ones nobody reviewed yet.
type screenshotCoverage struct {
	Branch string `json:"branch"`
	screenshotCoverageCounts
	// Files lists the least covered first.
	Files []screenshotCoverageFile `json:"files"`
}

func (s *postgresStore) createScreenshotMatch(ctx context.Context, actor principal, projectID, screenshotID string, input screenshotMatchCreate) (screenshotMatch, error) {
	if s.matches == nil {
		return screenshotMatch{}, errScreenshotMatchingUnavailable
	}
	if err := validateScreenshotMatchCreate(input); err != nil {
		return screenshotMatch{}, err
	}
	var process screenshotMatch
	err := s.withNativeProjectLoadedBy(ctx, actor, projectID, loadScreenshotWriteScope, func(tx pgx.Tx, scope projectScope) error {
		var status string
		var branch *string
		if _, err := uuid.Parse(screenshotID); err != nil {
			return errScreenshotNotFound
		}
		err := tx.QueryRow(ctx, `
			SELECT s.status, `+screenshotBranchNameSQL+` FROM project_visual_context_screenshots s
			WHERE s.id=$1 AND s.organization_id=$2 AND s.project_id=$3`,
			screenshotID, actor.OrganizationID, scope.ID,
		).Scan(&status, &branch)
		if errors.Is(err, pgx.ErrNoRows) {
			return errScreenshotNotFound
		}
		if err != nil {
			return fmt.Errorf("load screenshot: %w", err)
		}
		if status != "ready" {
			return errScreenshotNotReady
		}
		resolved, err := resolveScreenshotMatchScope(ctx, tx, actor, scope, input, branch)
		if err != nil {
			return err
		}
		process, err = insertScreenshotMatch(ctx, tx, actor, scope, screenshotID, resolved)
		return err
	})
	if err != nil {
		return screenshotMatch{}, err
	}
	s.enqueueScreenshotMatch(ctx, actor, projectID, &process)
	return process, nil
}

func validateScreenshotMatchCreate(input screenshotMatchCreate) error {
	filePath := strings.TrimSpace(input.FilePath)
	hasStrings := len(input.StringIDs) > 0 || len(input.Keys) > 0
	if filePath != "" && hasStrings {
		return errScreenshotMatchScope
	}
	if len(filePath) > 2048 || len(input.StringIDs)+len(input.Keys) > screenshotMatchMaxStrings {
		return errScreenshotMatchScope
	}
	if days := input.OverrideContextOlderThanDays; days != nil && (*days < 1 || *days > screenshotMatchMaxOverrideDays) {
		return errScreenshotMatchScope
	}
	for _, id := range input.StringIDs {
		if _, err := uuid.Parse(strings.TrimSpace(id)); err != nil {
			return errStringNotFound
		}
	}
	for _, key := range input.Keys {
		if key = strings.TrimSpace(key); key == "" || len(key) > 1000 {
			return errScreenshotMatchScope
		}
	}
	return nil
}

// resolveScreenshotMatchScope turns file paths and keys into ids. A key that exists in more than
// one file is ambiguous; match by stringIds or filePath instead. Both resolve on the
// screenshot's branch, the default branch when branch is nil.
func resolveScreenshotMatchScope(ctx context.Context, tx pgx.Tx, actor principal, scope projectScope, input screenshotMatchCreate, branch *string) (screenshotMatchScopeResolved, error) {
	resolved := screenshotMatchScopeResolved{overrideDays: input.OverrideContextOlderThanDays}
	if filePath := strings.TrimSpace(input.FilePath); filePath != "" {
		fileBranch := defaultBranchName
		if branch != nil {
			fileBranch = *branch
		}
		fileID, err := loadBranchSourceFileID(ctx, tx, actor, scope, filePath, fileBranch)
		if err != nil {
			return resolved, err
		}
		resolved.sourceFileID = &fileID
		return resolved, nil
	}
	inputs := make([]screenshotMarkerInput, 0, len(input.StringIDs)+len(input.Keys))
	for _, id := range input.StringIDs {
		inputs = append(inputs, screenshotMarkerInput{StringID: strings.TrimSpace(id)})
	}
	for _, key := range input.Keys {
		inputs = append(inputs, screenshotMarkerInput{Key: strings.TrimSpace(key)})
	}
	items, err := resolveScreenshotStrings(ctx, tx, actor, scope, inputs, branch)
	if err != nil {
		return resolved, err
	}
	seen := map[string]bool{}
	for _, item := range items {
		if !seen[item.id] {
			seen[item.id] = true
			resolved.keyIDs = append(resolved.keyIDs, item.id)
		}
	}
	return resolved, nil
}

func insertScreenshotMatch(ctx context.Context, db screenshotExec, actor principal, scope projectScope, screenshotID string, resolved screenshotMatchScopeResolved) (screenshotMatch, error) {
	process := screenshotMatch{ScreenshotID: screenshotID, Status: "queued", Relocate: resolved.relocate, Markers: []screenshotMarker{}}
	var keyIDs any
	if resolved.keyIDs != nil {
		keyIDs = resolved.keyIDs
	}
	var userID any
	if actor.UserID != "" {
		userID = actor.UserID
	}
	err := db.QueryRow(ctx, `
		INSERT INTO project_visual_context_match_processes (
			organization_id, project_id, screenshot_id, status,
			repository_source_file_id, translation_key_ids, override_context_older_than_days,
			relocate_bindings, created_by_user_id
		) VALUES ($1,$2,$3,'queued',$4,$5::uuid[],$6,$7,$8)
		RETURNING id, created_at, updated_at`,
		actor.OrganizationID, scope.ID, screenshotID,
		resolved.sourceFileID, keyIDs, resolved.overrideDays, resolved.relocate, userID,
	).Scan(&process.ID, &process.CreatedAt, &process.UpdatedAt)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == screenshotMatchActiveIndex {
		return screenshotMatch{}, errScreenshotMatchInProgress
	}
	if err != nil {
		return screenshotMatch{}, fmt.Errorf("insert screenshot match: %w", err)
	}
	return process, nil
}

// insertRelocationMatch queues a relocation run after an image replacement. It runs in a
// savepoint: when another run is already active it returns nil and the replacement still
// succeeds, because failing a CI upload over a busy matcher would lose the new image.
func insertRelocationMatch(ctx context.Context, tx pgx.Tx, actor principal, scope projectScope, screenshotID string) (*screenshotMatch, error) {
	savepoint, err := tx.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin relocation savepoint: %w", err)
	}
	process, err := insertScreenshotMatch(ctx, savepoint, actor, scope, screenshotID, screenshotMatchScopeResolved{relocate: true})
	if errors.Is(err, errScreenshotMatchInProgress) {
		if rollbackErr := savepoint.Rollback(ctx); rollbackErr != nil {
			return nil, fmt.Errorf("rollback relocation savepoint: %w", rollbackErr)
		}
		slog.InfoContext(ctx, "screenshot_relocation_skipped_active_match", "screenshot_id", screenshotID)
		return nil, nil
	}
	if err != nil {
		_ = savepoint.Rollback(ctx)
		return nil, err
	}
	if err := savepoint.Commit(ctx); err != nil {
		return nil, fmt.Errorf("release relocation savepoint: %w", err)
	}
	return &process, nil
}

// enqueueScreenshotMatch marks the run failed when the message cannot be sent, so callers can
// start another instead of waiting forever.
func (s *postgresStore) enqueueScreenshotMatch(ctx context.Context, actor principal, projectID string, process *screenshotMatch) {
	// The run row is already committed: finish sending, or record the failure, even when the
	// caller hangs up.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), screenshotMatchEnqueueTimeout)
	defer cancel()
	err := s.matches.enqueue(ctx, process.ID)
	if err == nil {
		return
	}
	slog.ErrorContext(ctx, "screenshot_match_enqueue_failed", "process_id", process.ID, "error", err)
	code := "enqueue_failed"
	if _, updateErr := s.pool.Exec(ctx, `
		UPDATE project_visual_context_match_processes
		SET status='failed', error_code=$3, completed_at=now(), updated_at=now()
		WHERE id=$1 AND organization_id=$2 AND status='queued'`,
		process.ID, actor.OrganizationID, code,
	); updateErr != nil {
		slog.ErrorContext(ctx, "screenshot_match_enqueue_failure_record_failed", "process_id", process.ID, "project_id", projectID, "error", updateErr)
		return
	}
	now := time.Now().UTC()
	process.Status = "failed"
	process.Error = &code
	process.CompletedAt = &now
}

func (s *postgresStore) getScreenshotMatch(ctx context.Context, actor principal, projectID, screenshotID, matchID string) (screenshotMatch, error) {
	scope, err := loadProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return screenshotMatch{}, err
	}
	if err := scope.requireNative(); err != nil {
		return screenshotMatch{}, err
	}
	if _, err := uuid.Parse(screenshotID); err != nil {
		return screenshotMatch{}, errScreenshotMatchNotFound
	}
	if _, err := uuid.Parse(matchID); err != nil {
		return screenshotMatch{}, errScreenshotMatchNotFound
	}
	process := screenshotMatch{ID: matchID, ScreenshotID: screenshotID, Markers: []screenshotMarker{}}
	err = s.pool.QueryRow(ctx, `
		SELECT status, relocate_bindings, checked_strings_count, bound_strings_count, missing_strings_count,
			error_code, created_at, updated_at, completed_at
		FROM project_visual_context_match_processes
		WHERE id=$1 AND screenshot_id=$2 AND organization_id=$3 AND project_id=$4`,
		matchID, screenshotID, actor.OrganizationID, scope.ID,
	).Scan(&process.Status, &process.Relocate, &process.CheckedStrings, &process.BoundStrings, &process.MissingStrings,
		&process.Error, &process.CreatedAt, &process.UpdatedAt, &process.CompletedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return screenshotMatch{}, errScreenshotMatchNotFound
	}
	if err != nil {
		return screenshotMatch{}, fmt.Errorf("load screenshot match: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT `+screenshotMarkerColumns+`
		FROM project_visual_context_bindings b
		JOIN project_translation_keys k ON k.id = b.translation_key_id
		LEFT JOIN repository_source_files f ON f.id = k.repository_source_file_id
		WHERE b.match_process_id=$1 AND b.organization_id=$2 AND b.project_id=$3
		ORDER BY b.created_at ASC, b.id ASC`,
		matchID, actor.OrganizationID, scope.ID,
	)
	if err != nil {
		return screenshotMatch{}, fmt.Errorf("list screenshot match markers: %w", err)
	}
	markers, err := collectRows(rows, scanScreenshotMarker)
	if err != nil {
		return screenshotMatch{}, err
	}
	process.Markers = markers
	return process, nil
}

func (s *postgresStore) renameScreenshot(ctx context.Context, actor principal, projectID, screenshotID string, name *string) (screenshot, error) {
	normalized := optionalScreenshotName(name)
	if normalized == nil {
		return screenshot{}, errScreenshotNameRequired
	}
	err := s.withNativeProjectLoadedBy(ctx, actor, projectID, loadScreenshotWriteScope, func(tx pgx.Tx, scope projectScope) error {
		if _, err := uuid.Parse(screenshotID); err != nil {
			return errScreenshotNotFound
		}
		tag, err := tx.Exec(ctx, `
			UPDATE project_visual_context_screenshots SET name=$4, updated_at=now()
			WHERE id=$1 AND organization_id=$2 AND project_id=$3`,
			screenshotID, actor.OrganizationID, scope.ID, *normalized,
		)
		if err != nil {
			return fmt.Errorf("rename screenshot: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return errScreenshotNotFound
		}
		return nil
	})
	if err != nil {
		return screenshot{}, err
	}
	return s.getScreenshot(ctx, actor, projectID, screenshotID)
}

// acceptScreenshotMarker keeps an automatic marker by making it manual, so it counts as covered
// and a later match cannot move it.
func (s *postgresStore) acceptScreenshotMarker(ctx context.Context, actor principal, projectID, screenshotID, markerID string) (screenshotMarker, error) {
	var marker screenshotMarker
	err := s.withNativeProjectLoadedBy(ctx, actor, projectID, loadScreenshotWriteScope, func(tx pgx.Tx, scope projectScope) error {
		if _, err := uuid.Parse(screenshotID); err != nil {
			return errScreenshotNotFound
		}
		if _, err := uuid.Parse(markerID); err != nil {
			return errScreenshotMarkerNotFound
		}
		tag, err := tx.Exec(ctx, `
			UPDATE project_visual_context_bindings
			SET source='manual', match_process_id=null, updated_at=now()
			WHERE id=$1 AND screenshot_id=$2 AND organization_id=$3 AND project_id=$4`,
			markerID, screenshotID, actor.OrganizationID, scope.ID,
		)
		if err != nil {
			return fmt.Errorf("accept screenshot marker: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return errScreenshotMarkerNotFound
		}
		marker, err = scanScreenshotMarker(tx.QueryRow(ctx, `
			SELECT `+screenshotMarkerColumns+`
			FROM project_visual_context_bindings b
			JOIN project_translation_keys k ON k.id = b.translation_key_id
			LEFT JOIN repository_source_files f ON f.id = k.repository_source_file_id
			WHERE b.id=$1`, markerID))
		return err
	})
	return marker, err
}

// screenshotCoverageSQL follows go-svc's visualContextCoverageSQL: hidden strings and callout
// fences are left out, as they are from progress.
const screenshotCoverageSQL = `
	SELECT f.source_path,
		count(*)::int,
		count(*) FILTER (WHERE b.has_manual)::int,
		count(*) FILTER (WHERE NOT b.has_manual)::int
	FROM project_translation_keys k
	LEFT JOIN (
		SELECT vb.translation_key_id, bool_or(vb.source = 'manual') AS has_manual
		FROM project_visual_context_bindings vb
		WHERE vb.organization_id=$1 AND vb.project_id=$2
		GROUP BY vb.translation_key_id
	) b ON b.translation_key_id = k.id
	LEFT JOIN repository_source_files f ON f.id = k.repository_source_file_id
	WHERE k.organization_id=$1 AND k.project_id=$2 AND k.branch_name=$3
		AND k.is_hidden = false
		AND trim(k.source_text) <> ':::' AND trim(k.source_text) NOT LIKE ':::callout%'
	GROUP BY f.source_path`

func (s *postgresStore) screenshotCoverage(ctx context.Context, actor principal, projectID, branch string) (screenshotCoverage, error) {
	scope, err := loadProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return screenshotCoverage{}, err
	}
	if err := scope.requireNative(); err != nil {
		return screenshotCoverage{}, err
	}
	branch = nativeproject.ResolveBranchName(branch)
	rows, err := s.pool.Query(ctx, screenshotCoverageSQL, actor.OrganizationID, scope.ID, branch)
	if err != nil {
		return screenshotCoverage{}, fmt.Errorf("count screenshot coverage: %w", err)
	}
	files, err := collectRows(rows, func(row rowScanner) (screenshotCoverageFile, error) {
		var file screenshotCoverageFile
		err := row.Scan(&file.FilePath, &file.TotalStrings, &file.CoveredStrings, &file.PendingStrings)
		file.UncoveredStrings = file.TotalStrings - file.CoveredStrings - file.PendingStrings
		return file, err
	})
	if err != nil {
		return screenshotCoverage{}, err
	}
	coverage := screenshotCoverage{Branch: branch, Files: files}
	if coverage.Files == nil {
		coverage.Files = []screenshotCoverageFile{}
	}
	for _, file := range coverage.Files {
		coverage.TotalStrings += file.TotalStrings
		coverage.CoveredStrings += file.CoveredStrings
		coverage.PendingStrings += file.PendingStrings
		coverage.UncoveredStrings += file.UncoveredStrings
	}
	sortScreenshotCoverageFiles(coverage.Files)
	return coverage, nil
}

// sortScreenshotCoverageFiles puts the least covered files first, then the larger, then by path.
// File-less strings go last among equals.
func sortScreenshotCoverageFiles(files []screenshotCoverageFile) {
	sort.SliceStable(files, func(i, j int) bool {
		a, b := files[i], files[j]
		left, right := a.CoveredStrings*b.TotalStrings, b.CoveredStrings*a.TotalStrings
		if left != right {
			return left < right
		}
		if a.TotalStrings != b.TotalStrings {
			return a.TotalStrings > b.TotalStrings
		}
		if (a.FilePath == nil) != (b.FilePath == nil) {
			return b.FilePath == nil
		}
		return a.FilePath != nil && *a.FilePath < *b.FilePath
	})
}
