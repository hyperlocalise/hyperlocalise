package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
)

// Job creation follows the platform's POST /api/v1/jobs: the same body, checks, and stored rows.
// It records the job only. String and file jobs are not started on an AI run here, and no
// usage is reserved for them.

const (
	maxJobMetadataEntries   = 50
	maxKeyJobTags           = 10
	maxIdempotencyKeyLength = 255
)

var (
	errJobSourceFileNotFound    = errors.New("job source file not found")
	errJobSourceFileUnsupported = errors.New("job source file format is not supported")
	errIdempotencyKeyReused     = errors.New("idempotency key reused with a different request")
	errKeyJobNoStrings          = errors.New("no strings match the key job selection")
	errKeyJobMixedBranches      = errors.New("key job strings are on more than one branch")
	errAfterJobNotFound         = errors.New("the job to come after is not in the project")
	errOwnerDidEarlierStep      = errors.New("the owner owns an earlier task this one comes after")
)

// taskStepStored is how a file task's step is saved and titled, as the web app's
// TASK_STEP_STORED: the visual workflow Assign task step saves post-edit as edit.
var taskStepStored = map[string]struct{ Step, TitlePrefix string }{
	"translate": {"translate", "Translate"},
	"post_edit": {"edit", "Post-edit"},
	"proofread": {"proofread", "Proofread"},
}

// jobFormatMismatchError names the format the source file's name implies.
type jobFormatMismatchError struct{ Expected string }

func (e jobFormatMismatchError) Error() string { return "source file format mismatch" }

var (
	projectBranchPattern = regexp.MustCompile(`^[A-Za-z0-9._](?:[A-Za-z0-9._/-]{0,126}[A-Za-z0-9._])?$`)
	keyTagPattern        = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)
)

// checkedBranch trims and normalizes a job's branch, as the web app's fileJobBranchSchema does.
func checkedBranch(value string) (string, bool) {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" || len(trimmed) > 128 || !validBranchName(trimmed) {
		return "", false
	}
	return nativejob.NormalizeBranchName(trimmed), true
}

func validBranchName(value string) bool {
	name := nativejob.NormalizeBranchName(value)
	return projectBranchPattern.MatchString(name) && !strings.Contains(name, "//")
}

// normalizeJobProjectID follows the web app's normalizeProjectId: trimmed, and URL-decoded at
// most twice.
func normalizeJobProjectID(value string) string {
	projectID := strings.TrimSpace(value)
	for i := 0; i < 2 && strings.Contains(projectID, "%"); i++ {
		decoded, err := url.PathUnescape(projectID)
		if err != nil || decoded == projectID {
			break
		}
		projectID = decoded
	}
	return projectID
}

type jobCreateBody struct {
	Type        string             `json:"type"`
	ProjectID   string             `json:"projectId"`
	Title       *string            `json:"title"`
	Description *string            `json:"description"`
	DueAt       *string            `json:"dueAt"`
	OwnerEmail  *string            `json:"ownerEmail"`
	Assignees   []jobAssignee      `json:"assignees"`
	Assignment  *jobAssignmentRule `json:"assignment"`
	StringInput *stringJobInput    `json:"stringInput"`
	FileInput   *fileJobInput      `json:"fileInput"`
	KeysInput   *keysJobInput      `json:"keysInput"`
	// CustomFields are values of the workspace's own fields, by field key or id.
	CustomFields map[string]json.RawMessage `json:"customFields"`
}

type stringJobInput struct {
	SourceText    string            `json:"sourceText"`
	SourceLocale  string            `json:"sourceLocale"`
	TargetLocales []string          `json:"targetLocales"`
	Metadata      map[string]string `json:"metadata,omitempty"`
	Context       *string           `json:"context,omitempty"`
	MaxLength     *int              `json:"maxLength,omitempty"`
}

type fileJobInput struct {
	SourceFileID  string            `json:"sourceFileId"`
	FileFormat    string            `json:"fileFormat"`
	SourceLocale  string            `json:"sourceLocale"`
	TargetLocales []string          `json:"targetLocales"`
	Metadata      map[string]string `json:"metadata,omitempty"`
	Branch        *string           `json:"branch,omitempty"`
	// Pretranslation overrides the project's pre-translation settings for this AI file job only.
	Pretranslation *nativeproject.PretranslationPatch `json:"pretranslation,omitempty"`
	// Step makes the job a task for a person (translate, post_edit, or proofread) instead of AI work.
	Step *string `json:"step,omitempty"`
	// After is the job a task comes after: it waits until that job is marked done or cancelled.
	After *string `json:"after,omitempty"`
	// DifferentReviewer, with After, is who may not own the task: none, previous (whoever owns the
	// job right before it) or all_earlier (whoever owns any job before it in the chain).
	DifferentReviewer *string `json:"differentReviewer,omitempty"`
}

// differentReviewerModes are the values of fileInput.differentReviewer, as DIFFERENT_REVIEWER_MODES
// in the web app's different-reviewer.ts.
var differentReviewerModes = map[string]struct{}{"none": {}, "previous": {}, "all_earlier": {}}

type keysJobInput struct {
	SourceLocale        string            `json:"sourceLocale"`
	TargetLocales       []string          `json:"targetLocales"`
	Metadata            map[string]string `json:"metadata,omitempty"`
	StringIDs           []string          `json:"stringIds,omitempty"`
	Keys                []string          `json:"keys,omitempty"`
	Tags                []string          `json:"tags,omitempty"`
	OverwriteUnapproved *bool             `json:"overwriteUnapproved,omitempty"`
	// Branch is the branch whose strings keys and tags match; the default branch when omitted.
	// Picked stringIds are on their own branch, which must then be this one when it is given.
	Branch *string `json:"branch,omitempty"`
}

// jobCreate is a checked create request.
type jobCreate struct {
	Type        string
	ProjectID   string
	Title       string
	Description string
	DueAt       *time.Time
	OwnerEmail  string
	// Assignees and Assignment give a file task with a step to several people and teams.
	Assignees  []jobAssignee
	Assignment *jobAssignmentRule
	String     *stringJobInput
	File       *fileJobInput
	Keys       *keysJobInput
	// CustomFields is nil when the request sets none.
	CustomFields map[string]json.RawMessage
}

// jobIdempotency is the Idempotency-Key header and the request's hash.
type jobIdempotency struct {
	Key         string
	RequestHash string
}

type createdJobResult struct {
	ID     string `json:"id"`
	Type   string `json:"type"`
	Status string `json:"status"`
}

// tooManyTargetLocalesMessage names the limit, so a refused request says why.
func tooManyTargetLocalesMessage(got int) string {
	return fmt.Sprintf("A job can have at most %d target languages (got %d)", maxJobTargetLocales, got)
}

// targetLocaleCount is how many target locales the body's input asks for.
func (b jobCreateBody) targetLocaleCount() int {
	switch {
	case b.StringInput != nil:
		return len(b.StringInput.TargetLocales)
	case b.FileInput != nil:
		return len(b.FileInput.TargetLocales)
	case b.KeysInput != nil:
		return len(b.KeysInput.TargetLocales)
	}
	return 0
}

func trimLocales(values []string) ([]string, bool) {
	if len(values) == 0 || len(values) > maxJobTargetLocales {
		return nil, false
	}
	out := make([]string, len(values))
	for i, value := range values {
		value = strings.TrimSpace(value)
		if value == "" || len(value) > 32 {
			return nil, false
		}
		out[i] = value
	}
	return out, true
}

func validJobMetadata(metadata map[string]string) bool {
	if len(metadata) > maxJobMetadataEntries {
		return false
	}
	for key, value := range metadata {
		if len([]rune(key)) > 100 || len([]rune(value)) > 1000 {
			return false
		}
	}
	return true
}

func trimmedSourceLocale(value string) (string, bool) {
	value = strings.TrimSpace(value)
	return value, value != "" && len(value) <= 32
}

// check trims and validates the body as the platform's createPublicJobBodySchema does.
func (b jobCreateBody) check() (jobCreate, bool) {
	out := jobCreate{Type: b.Type, ProjectID: normalizeJobProjectID(b.ProjectID)}
	if len(b.CustomFields) > 0 {
		out.CustomFields = b.CustomFields
	}
	if out.ProjectID == "" || len(out.ProjectID) > 128 {
		return jobCreate{}, false
	}
	if b.Title != nil {
		out.Title = strings.TrimSpace(*b.Title)
		if out.Title == "" || len([]rune(out.Title)) > 256 {
			return jobCreate{}, false
		}
	}
	if b.Description != nil {
		out.Description = strings.TrimSpace(*b.Description)
		if len([]rune(out.Description)) > 2048 {
			return jobCreate{}, false
		}
	}
	if b.DueAt != nil {
		due, err := time.Parse(time.RFC3339, *b.DueAt)
		if err != nil {
			return jobCreate{}, false
		}
		out.DueAt = &due
	}
	if b.OwnerEmail != nil {
		out.OwnerEmail = strings.TrimSpace(*b.OwnerEmail)
		if !validEmail(out.OwnerEmail) {
			return jobCreate{}, false
		}
	}

	if b.Assignees != nil {
		if len(b.Assignees) == 0 || len(b.Assignees) > maxTaskAssignees {
			return jobCreate{}, false
		}
		out.Assignees = make([]jobAssignee, len(b.Assignees))
		for i, assignee := range b.Assignees {
			checked, ok := assignee.check()
			if !ok {
				return jobCreate{}, false
			}
			out.Assignees[i] = checked
		}
	}
	if b.Assignment != nil {
		if !b.Assignment.valid() {
			return jobCreate{}, false
		}
		out.Assignment = b.Assignment
	}

	inputs := 0
	for _, set := range []bool{b.StringInput != nil, b.FileInput != nil, b.KeysInput != nil} {
		if set {
			inputs++
		}
	}
	if inputs != 1 {
		return jobCreate{}, false
	}
	var ok bool
	switch b.Type {
	case "string":
		if b.StringInput == nil {
			return jobCreate{}, false
		}
		input := *b.StringInput
		input.SourceText = strings.TrimSpace(input.SourceText)
		if input.SourceText == "" || len([]rune(input.SourceText)) > 100_000 {
			return jobCreate{}, false
		}
		if input.SourceLocale, ok = trimmedSourceLocale(input.SourceLocale); !ok {
			return jobCreate{}, false
		}
		if input.TargetLocales, ok = trimLocales(input.TargetLocales); !ok {
			return jobCreate{}, false
		}
		if !validJobMetadata(input.Metadata) || (input.Context != nil && len([]rune(*input.Context)) > 20_000) ||
			(input.MaxLength != nil && (*input.MaxLength < 1 || *input.MaxLength > 100_000)) {
			return jobCreate{}, false
		}
		out.String = &input
	case "file":
		if b.FileInput == nil {
			return jobCreate{}, false
		}
		input := *b.FileInput
		input.SourceFileID = strings.TrimSpace(input.SourceFileID)
		if input.SourceFileID == "" || len(input.SourceFileID) > 128 || !nativejob.ValidFileFormat(input.FileFormat) {
			return jobCreate{}, false
		}
		if input.SourceLocale, ok = trimmedSourceLocale(input.SourceLocale); !ok {
			return jobCreate{}, false
		}
		if input.TargetLocales, ok = trimLocales(input.TargetLocales); !ok {
			return jobCreate{}, false
		}
		if !validJobMetadata(input.Metadata) {
			return jobCreate{}, false
		}
		if input.Branch != nil {
			normalized, ok := checkedBranch(*input.Branch)
			if !ok {
				return jobCreate{}, false
			}
			input.Branch = &normalized
		}
		if input.Pretranslation != nil {
			if input.Pretranslation.MemoryThreshold != nil &&
				(*input.Pretranslation.MemoryThreshold < nativeproject.MinPretranslationMemoryThreshold ||
					*input.Pretranslation.MemoryThreshold > nativeproject.MaxPretranslationMemoryThreshold) {
				return jobCreate{}, false
			}
			if input.Pretranslation.LockExactMatches != nil && *input.Pretranslation.LockExactMatches &&
				input.Pretranslation.ConfirmExactMatches != nil && !*input.Pretranslation.ConfirmExactMatches {
				return jobCreate{}, false
			}
		}
		if input.Step != nil {
			if _, known := taskStepStored[*input.Step]; !known {
				return jobCreate{}, false
			}
		}
		if input.After != nil {
			after := strings.TrimSpace(*input.After)
			if input.Step == nil || after == "" || len(after) > 128 {
				return jobCreate{}, false
			}
			input.After = &after
		}
		if input.DifferentReviewer != nil {
			if _, known := differentReviewerModes[*input.DifferentReviewer]; !known || input.After == nil {
				return jobCreate{}, false
			}
		}
		out.File = &input
	case "keys":
		if b.KeysInput == nil {
			return jobCreate{}, false
		}
		input := *b.KeysInput
		if input.SourceLocale, ok = trimmedSourceLocale(input.SourceLocale); !ok {
			return jobCreate{}, false
		}
		if input.TargetLocales, ok = trimLocales(input.TargetLocales); !ok {
			return jobCreate{}, false
		}
		if !validJobMetadata(input.Metadata) || (input.OverwriteUnapproved != nil && *input.OverwriteUnapproved) {
			return jobCreate{}, false
		}
		selections := 0
		if input.StringIDs != nil {
			selections++
			if len(input.StringIDs) == 0 || len(input.StringIDs) > maxJobStrings {
				return jobCreate{}, false
			}
			for _, id := range input.StringIDs {
				if _, err := uuid.Parse(id); err != nil || len(id) != 36 {
					return jobCreate{}, false
				}
			}
		}
		if input.Keys != nil {
			selections++
			if len(input.Keys) == 0 || len(input.Keys) > maxJobStrings {
				return jobCreate{}, false
			}
			for i, key := range input.Keys {
				input.Keys[i] = strings.TrimSpace(key)
				if input.Keys[i] == "" || len([]rune(input.Keys[i])) > 1000 {
					return jobCreate{}, false
				}
			}
		}
		if input.Tags != nil {
			selections++
			if len(input.Tags) == 0 || len(input.Tags) > maxKeyJobTags {
				return jobCreate{}, false
			}
			for _, tag := range input.Tags {
				if !keyTagPattern.MatchString(tag) {
					return jobCreate{}, false
				}
			}
		}
		if selections != 1 {
			return jobCreate{}, false
		}
		if input.Branch != nil {
			normalized, ok := checkedBranch(*input.Branch)
			if !ok {
				return jobCreate{}, false
			}
			input.Branch = &normalized
		}
		out.Keys = &input
	default:
		return jobCreate{}, false
	}
	return out, true
}

func optionalText(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

func sortedUnique(values []string) []string {
	if values == nil {
		return nil
	}
	seen := map[string]struct{}{}
	out := []string{}
	for _, value := range values {
		if _, dup := seen[value]; !dup {
			seen[value] = struct{}{}
			out = append(out, value)
		}
	}
	sort.Strings(out)
	return out
}

func hashedLocale(value string) string {
	if canonical, ok := nativejob.CanonicalLocale(value); ok {
		return canonical
	}
	return value
}

func nonEmptyMetadata(metadata map[string]string) map[string]string {
	if len(metadata) == 0 {
		return nil
	}
	return metadata
}

// requestHash ports the platform's hashPublicJobRequest, field for field and in the same key
// order, so an Idempotency-Key used on either API matches the same request.
func (j jobCreate) requestHash() (string, error) {
	type shared struct {
		Type        string             `json:"type"`
		ProjectID   string             `json:"projectId"`
		Title       *string            `json:"title,omitempty"`
		Description *string            `json:"description,omitempty"`
		DueAt       *string            `json:"dueAt,omitempty"`
		OwnerEmail  *string            `json:"ownerEmail,omitempty"`
		Assignees   []jobAssignee      `json:"assignees,omitempty"`
		Assignment  *jobAssignmentRule `json:"assignment,omitempty"`
		// The platform never sees these (createTranslationJob), so it has no such key.
		CustomFields map[string]json.RawMessage `json:"customFields,omitempty"`
	}
	base := shared{
		Assignees: hashedAssignees(j.Assignees), Assignment: j.Assignment, CustomFields: j.CustomFields,
		Type: j.Type, ProjectID: j.ProjectID, Title: optionalText(j.Title),
		Description: optionalText(j.Description), OwnerEmail: optionalText(strings.ToLower(j.OwnerEmail)),
	}
	if j.DueAt != nil {
		due := j.DueAt.UTC().Format("2006-01-02T15:04:05.000Z")
		base.DueAt = &due
	}
	var canonical any
	switch j.Type {
	case "keys":
		targets := make([]string, len(j.Keys.TargetLocales))
		for i, locale := range j.Keys.TargetLocales {
			targets[i] = hashedLocale(locale)
		}
		canonical = struct {
			shared
			KeysInput keysJobHashInput `json:"keysInput"`
		}{base, keysJobHashInput{
			SourceLocale:  hashedLocale(j.Keys.SourceLocale),
			TargetLocales: sortedUnique(targets),
			Metadata:      nonEmptyMetadata(j.Keys.Metadata),
			StringIDs:     sortedUnique(j.Keys.StringIDs),
			Keys:          sortedUnique(j.Keys.Keys),
			Tags:          sortedUnique(j.Keys.Tags),
			Branch:        j.Keys.Branch,
		}}
	case "string":
		input := *j.String
		input.Metadata = nonEmptyMetadata(input.Metadata)
		canonical = struct {
			shared
			StringInput stringJobInput `json:"stringInput"`
		}{base, input}
	default:
		input := *j.File
		input.Metadata = nonEmptyMetadata(input.Metadata)
		canonical = struct {
			shared
			FileInput fileJobInput `json:"fileInput"`
		}{base, input}
	}
	var buf bytes.Buffer
	encoder := json.NewEncoder(&buf)
	// JSON.stringify leaves <, > and & as they are.
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(canonical); err != nil {
		return "", err
	}
	sum := sha256.Sum256(bytes.TrimSuffix(buf.Bytes(), []byte("\n")))
	return hex.EncodeToString(sum[:]), nil
}

// keysJobHashInput is a key job's input as the request hash canonicalizes it.
type keysJobHashInput struct {
	SourceLocale  string            `json:"sourceLocale"`
	TargetLocales []string          `json:"targetLocales"`
	Metadata      map[string]string `json:"metadata,omitempty"`
	StringIDs     []string          `json:"stringIds,omitempty"`
	Keys          []string          `json:"keys,omitempty"`
	Tags          []string          `json:"tags,omitempty"`
	Branch        *string           `json:"branch,omitempty"`
}

func validIdempotencyKey(key string) bool {
	if key == "" || len(key) > maxIdempotencyKeyLength {
		return false
	}
	for i := 0; i < len(key); i++ {
		if key[i] < 0x21 || key[i] > 0x7e {
			return false
		}
	}
	return true
}

// startsTranslation reports whether a job is AI translation work: a string job, or a file job
// without a step. Key jobs and file jobs with a step are tasks for people.
func (j jobCreate) startsTranslation() bool {
	return j.Type == "string" || (j.Type == "file" && j.File.Step == nil)
}

// createJob creates a job, as the platform's POST /api/v1/jobs does. This service records tasks
// for people itself. AI translation jobs go to the platform's route (see platform.go), which also
// reserves their usage and starts them; it takes the same body and Idempotency-Key, hashed the same
// way, and answers with the same shape.
func (s apiServer) createJob(w http.ResponseWriter, r *http.Request) {
	p, ok := s.authenticateWithStore(w, r, "jobs:write")
	if !ok {
		return
	}
	raw, ok := readBodyLimit(w, r, maxJobCreateBodyBytes)
	if !ok {
		return
	}
	var body jobCreateBody
	if !decodeJSONBodyLimit(w, r, &body, maxJobCreateBodyBytes) {
		return
	}
	input, valid := body.check()
	if !valid {
		if count := body.targetLocaleCount(); count > maxJobTargetLocales {
			writeError(w, http.StatusBadRequest, "invalid_job_payload", tooManyTargetLocalesMessage(count))
			return
		}
		writeError(w, http.StatusBadRequest, "invalid_job_payload", "Invalid job payload")
		return
	}
	var idempotency *jobIdempotency
	if keys := r.Header.Values("Idempotency-Key"); len(keys) > 0 {
		if len(keys) != 1 || !validIdempotencyKey(keys[0]) {
			writeError(w, http.StatusBadRequest, "invalid_idempotency_key", "Idempotency-Key must be 1 to 255 printable ASCII characters")
			return
		}
		if input.startsTranslation() {
			s.createTranslationJob(w, r, p, raw, input.CustomFields, keys[0])
			return
		}
		hash, err := input.requestHash()
		if err != nil {
			writeStoreError(w, err, "hash job request")
			return
		}
		idempotency = &jobIdempotency{Key: keys[0], RequestHash: hash}
	} else if input.startsTranslation() {
		s.createTranslationJob(w, r, p, raw, input.CustomFields, "")
		return
	}
	created, replayed, err := s.store.createJob(r.Context(), p, input, idempotency)
	if err != nil {
		if errors.As(err, &customfield.ValidationError{}) {
			writeCustomFieldError(w, err, "create job")
			return
		}
		writeJobCreateError(w, err)
		return
	}
	status := http.StatusCreated
	if replayed {
		w.Header().Set("Idempotent-Replayed", "true")
		status = http.StatusOK
	}
	writeJSON(w, status, struct {
		Job createdJobResult `json:"job"`
	}{created})
}

const (
	jobCreatePath         = "/api/v1/jobs"
	maxJobCreateBodyBytes = 1 << 20
)

// jobCreateHeaders are the platform response headers passed back to the caller.
var jobCreateHeaders = []string{"Content-Type", "Idempotent-Replayed", "Retry-After"}

// withoutCustomFields is a job request body for the platform, which refuses customFields.
func withoutCustomFields(body []byte) ([]byte, error) {
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(body, &fields); err != nil {
		return nil, err
	}
	delete(fields, "customFields")
	return json.Marshal(fields)
}

// createTranslationJob sends a checked AI translation job to the platform, which records it and
// queues it to start. The platform knows nothing of custom fields: they are checked first and set
// once the job exists. A replay sets them again, so a caller whose fields could not be saved
// gets them by sending the same request.
func (s apiServer) createTranslationJob(w http.ResponseWriter, r *http.Request, p principal, body []byte,
	customFields map[string]json.RawMessage, idempotencyKey string,
) {
	if customFields != nil {
		if err := s.store.checkJobCustomFields(r.Context(), p, customFields); err != nil {
			writeCustomFieldError(w, err, "check job custom fields")
			return
		}
		var err error
		if body, err = withoutCustomFields(body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid_body", "Request body must be a valid JSON object")
			return
		}
	}
	if s.platform == nil {
		logRequestFailure(w, "platform_request_failed", "configure", errPlatformNotConfigured)
		writeError(w, http.StatusServiceUnavailable, "job_queue_unavailable", "AI translation jobs are temporarily unavailable")
		return
	}
	req, err := s.platform.newRequest(r, http.MethodPost, jobCreatePath, bytes.NewReader(body))
	if err != nil {
		logRequestFailure(w, "platform_request_failed", "build", platformError(err))
		writeError(w, http.StatusServiceUnavailable, "job_queue_unavailable", "AI translation jobs are temporarily unavailable")
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	if idempotencyKey != "" {
		req.Header.Set("Idempotency-Key", idempotencyKey)
	}
	// The platform may take up to its client timeout to record the job; keep the connection
	// writable that long, plus the usual write timeout to relay its answer.
	extendWriteDeadline(w, platformRequestTimeout+writeTimeout)
	resp, err := s.platform.http.Do(req)
	if err != nil {
		logRequestFailure(w, "platform_request_failed", "send", platformError(err))
		writeError(w, http.StatusServiceUnavailable, "job_queue_unavailable", "AI translation jobs are temporarily unavailable")
		return
	}
	defer func() { _ = resp.Body.Close() }()
	if !platformAnswered(resp) {
		logPlatformNotAnswered(w, resp)
		writeError(w, http.StatusServiceUnavailable, "job_queue_unavailable", "AI translation jobs are temporarily unavailable")
		return
	}
	if customFields != nil && (resp.StatusCode == http.StatusCreated || resp.StatusCode == http.StatusOK) {
		answer, err := io.ReadAll(io.LimitReader(resp.Body, maxJobCreateBodyBytes))
		if err != nil {
			writeStoreError(w, err, "read created job")
			return
		}
		var created struct {
			Job createdJobResult `json:"job"`
		}
		if err := json.Unmarshal(answer, &created); err != nil {
			writeStoreError(w, err, "read created job")
			return
		}
		if _, err := s.store.setJobCustomFields(r.Context(), p, created.Job.ID, customFields); err != nil {
			writeCustomFieldError(w, err, "set job custom fields")
			return
		}
		resp.Body = io.NopCloser(bytes.NewReader(answer))
	}
	relayPlatformResponse(w, resp, jobCreateHeaders)
}

// readBodyLimit reads the whole body, at most limit bytes, and puts it back for the decoder.
func readBodyLimit(w http.ResponseWriter, r *http.Request, limit int64) ([]byte, bool) {
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "body_too_large", "Request body is too large")
			return nil, false
		}
		writeError(w, http.StatusBadRequest, "invalid_body", "Request body must be a valid JSON object")
		return nil, false
	}
	r.Body = io.NopCloser(bytes.NewReader(raw))
	return raw, true
}

func writeJobCreateError(w http.ResponseWriter, err error) {
	var localeErr nativejob.LocaleError
	var mismatch jobFormatMismatchError
	var budget nativejob.BudgetError
	var assignees jobAssigneesError
	var audience taskAudienceError
	var clash nativejob.StringsInActiveTaskError
	var unknown keyJobUnknownKeysError
	switch {
	case errors.As(err, &unknown):
		servicelog.NoteCode(w, "unknown_keys")
		writeJSON(w, http.StatusBadRequest, struct {
			Error   string              `json:"error"`
			Message string              `json:"message"`
			Details map[string][]string `json:"details"`
		}{
			"unknown_keys", "Some keys are not visible strings in the project's files on this branch",
			map[string][]string{"keys": unknown.Keys},
		})
	case errors.As(err, &clash):
		writeStringsInActiveTask(w, clash)
	case errors.As(err, &assignees):
		writeError(w, http.StatusBadRequest, "invalid_job_assignees", assignees.Message)
	case errors.As(err, &audience):
		writeError(w, http.StatusBadRequest, "invalid_task_audience", audience.Message)
	case errors.As(err, &localeErr):
		writeError(w, http.StatusBadRequest, localeErr.Code, localeErr.Message)
	case errors.As(err, &mismatch):
		servicelog.NoteCode(w, "source_file_format_mismatch")
		writeJSON(w, http.StatusBadRequest, struct {
			Error   string            `json:"error"`
			Message string            `json:"message"`
			Details map[string]string `json:"details"`
		}{
			"source_file_format_mismatch", "Source file format does not match the requested format",
			map[string]string{"expectedFileFormat": mismatch.Expected},
		})
	case errors.As(err, &budget):
		writeError(w, http.StatusTooManyRequests, "organization_job_budget_exceeded", budget.Message)
	case errors.Is(err, errJobSourceFileNotFound):
		writeError(w, http.StatusNotFound, "source_file_not_found", "Source file not found")
	case errors.Is(err, errJobSourceFileUnsupported):
		writeError(w, http.StatusBadRequest, "unsupported_source_file_format", "Unsupported source file format")
	case errors.Is(err, errJobOwnerNotFound):
		writeError(w, http.StatusBadRequest, "owner_not_found", "Owner must be a member of this workspace")
	case errors.Is(err, errJobOwnerVendor):
		writeError(w, http.StatusBadRequest, "vendor_owner_not_allowed", vendorOwnerNotAllowedMessage)
	case errors.Is(err, errIdempotencyKeyReused):
		writeError(w, http.StatusUnprocessableEntity, "idempotency_key_reused", "Idempotency-Key was already used with a different request")
	case errors.Is(err, errOwnerDidEarlierStep):
		writeError(w, http.StatusBadRequest, "assignee_same_as_previous_review", "The owner owns an earlier task this one comes after. Choose someone else.")
	case errors.Is(err, errAfterJobNotFound):
		writeError(w, http.StatusBadRequest, "after_job_not_found", "after must be a job in the same project")
	case errors.Is(err, errKeyJobNoStrings):
		writeError(w, http.StatusBadRequest, "no_strings_matched", "No visible strings in the project's files match the selection")
	case errors.Is(err, errKeyJobMixedBranches):
		writeError(w, http.StatusBadRequest, "mixed_branches", "A key job holds strings from one branch only")
	case errors.Is(err, errKeyJobTooManyStrings):
		writeError(w, http.StatusBadRequest, "too_many_strings", "A key job holds at most 5,000 strings")
	case errors.Is(err, errProjectNotNative):
		writeError(w, http.StatusConflict, "project_not_native", "Tasks made of strings are for native projects")
	default:
		writeBranchStoreError(w, err, "create job")
	}
}

// writeStringsInActiveTask names the unfinished tasks that already hold the strings.
func writeStringsInActiveTask(w http.ResponseWriter, clash nativejob.StringsInActiveTaskError) {
	servicelog.NoteCode(w, nativejob.StringsInActiveTaskCode)
	writeJSON(w, http.StatusConflict, struct {
		Error   string              `json:"error"`
		Message string              `json:"message"`
		Details map[string][]string `json:"details"`
	}{
		nativejob.StringsInActiveTaskCode, nativejob.StringsInActiveTaskMessage,
		map[string][]string{"jobIds": clash.JobIDs},
	})
}

// maxTaskAssignees is the web app's MAX_TASK_AUDIENCE_ENTRIES.
const maxTaskAssignees = 50

// maxClaimWithinHours is the web app's MAX_CLAIM_WITHIN_HOURS.
const maxClaimWithinHours = 24 * 30

var taskAssigneeRoles = []string{"admin", "localization_manager", "developer", "reviewer", "translator"}

// check trims and validates one assignee: an email or a team id, with up to five roles.
func (a jobAssignee) check() (jobAssignee, bool) {
	if (a.Email == nil) == (a.TeamID == nil) || len(a.Roles) > 5 || (a.Roles != nil && len(a.Roles) == 0) {
		return jobAssignee{}, false
	}
	for _, role := range a.Roles {
		if !member(role, taskAssigneeRoles...) {
			return jobAssignee{}, false
		}
	}
	out := jobAssignee{Roles: a.Roles}
	if a.Email != nil {
		email := strings.TrimSpace(*a.Email)
		if !validEmail(email) {
			return jobAssignee{}, false
		}
		out.Email = &email
		return out, true
	}
	teamID, err := uuid.Parse(strings.TrimSpace(*a.TeamID))
	if err != nil {
		return jobAssignee{}, false
	}
	id := teamID.String()
	out.TeamID = &id
	return out, true
}

func (a jobAssignmentRule) valid() bool {
	if a.Mode != "claim" && a.Mode != "auto" {
		return false
	}
	if a.Strategy != nil && !member(*a.Strategy, "least_busy", "round_robin", "first") {
		return false
	}
	return a.ClaimWithinHours == nil || (*a.ClaimWithinHours >= 1 && *a.ClaimWithinHours <= maxClaimWithinHours)
}

// hashedAssignees is the assignees as hashPublicJobRequest canonicalizes them: emails
// lowercased, roles sorted without repeats.
func hashedAssignees(assignees []jobAssignee) []jobAssignee {
	if assignees == nil {
		return nil
	}
	out := make([]jobAssignee, len(assignees))
	for i, assignee := range assignees {
		out[i] = jobAssignee{TeamID: assignee.TeamID, Roles: sortedUnique(assignee.Roles)}
		if assignee.Email != nil {
			email := strings.ToLower(*assignee.Email)
			out[i].Email = &email
		}
	}
	return out
}
