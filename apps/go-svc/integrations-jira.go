package main

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"golang.org/x/sync/errgroup"
)

const (
	jiraPipesSlug         = "jira"
	jiraAPIURL            = "https://api.atlassian.com"
	jiraPageSize          = 100
	jiraRequestFailedCode = "jira_request_failed"
	// jiraProjectsMax bounds the projects listed for one site.
	jiraProjectsMax = 2000
	jiraConcurrency = 5
	// jiraIssueTypesTried bounds how many issue types are checked for fields we cannot fill.
	jiraIssueTypesTried = 10
	jiraSiteIDMax       = 128
	jiraProjectIDMax    = 32
)

var jiraTracker = issueTracker{slug: "jira", name: "Jira"}

// jiraFilledFields are the fields of a new issue that we send, or that Jira fills itself.
var jiraFilledFields = map[string]bool{"project": true, "issuetype": true, "summary": true, "description": true, "reporter": true}

// jiraIssueTypeOrder is the order in which issue types are tried, by lower-case name. Others follow.
var jiraIssueTypeOrder = []string{"task", "bug", "story"}

// jiraPriorityNames are the names that Jira gives its own priorities. A site can rename them, and
// then the issue gets the project's default priority.
var jiraPriorityNames = map[issuePriority]string{
	issuePriorityUrgent: "Highest",
	issuePriorityHigh:   "High",
	issuePriorityMedium: "Medium",
	issuePriorityLow:    "Low",
}

// jiraSite is a Jira Cloud site the person let us use. An Atlassian account can have several.
type jiraSite struct {
	ID     string   `json:"id"`
	Name   string   `json:"name"`
	URL    string   `json:"url"`
	Scopes []string `json:"scopes"`
}

type jiraProject struct {
	SiteID   string `json:"siteId"`
	SiteName string `json:"siteName"`
	ID       string `json:"id"`
	Key      string `json:"key"`
	Name     string `json:"name"`
}

type jiraIssueType struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Subtask        bool   `json:"subtask"`
	HierarchyLevel int    `json:"hierarchyLevel"`
}

type jiraField struct {
	FieldID         string            `json:"fieldId"`
	Name            string            `json:"name"`
	Required        bool              `json:"required"`
	HasDefaultValue bool              `json:"hasDefaultValue"`
	AllowedValues   []json.RawMessage `json:"allowedValues"`
}

// jiraIssueForm is the issue type to use in a project, and which of our values it takes.
type jiraIssueForm struct {
	typeID         string
	hasDescription bool
	// priorityIDs holds the ids of Jira's own priorities, by lower-case name.
	priorityIDs map[string]string
}

func jiraFailure(code, message string) error {
	status := http.StatusServiceUnavailable
	switch code {
	case "jira_not_connected", "jira_pipes_needs_reauthorization", "jira_credentials_invalid", "jira_project_unavailable", "jira_required_fields":
		status = http.StatusBadRequest
	case "jira_rate_limited":
		status = http.StatusTooManyRequests
	}
	return pipesFailure(status, code, message)
}

func jiraStatusFailure(status int, body []byte) error {
	var answer struct {
		ErrorMessages []string          `json:"errorMessages"`
		Errors        map[string]string `json:"errors"`
	}
	// An answer that is not JSON is judged by its status alone.
	_ = json.Unmarshal(body, &answer)
	reasons := answer.ErrorMessages
	for field, reason := range answer.Errors {
		reasons = append(reasons, field+": "+reason)
	}
	slices.Sort(reasons)
	message := fmt.Sprintf("Jira returned HTTP %d.", status)
	if len(reasons) > 0 {
		message = truncateIssueText(strings.Join(reasons, " "), issueTextMax)
	}
	switch status {
	case http.StatusUnauthorized:
		return jiraFailure("jira_credentials_invalid", message)
	case http.StatusForbidden, http.StatusNotFound:
		return jiraFailure("jira_project_unavailable", message)
	case http.StatusTooManyRequests:
		return jiraFailure("jira_rate_limited", message)
	}
	return jiraFailure(jiraRequestFailedCode, message)
}

func (api *pipesAPI) jiraToken(ctx context.Context, actor pipesActor) (string, error) {
	token, err := api.pipeAccessToken(ctx, actor, jiraPipesSlug)
	var failure *pipesError
	if !errors.As(err, &failure) {
		return token, err
	}
	switch failure.code {
	case "pipes_not_connected":
		return "", jiraFailure("jira_not_connected", "Connect Jira in Integrations before using it.")
	case "pipes_needs_reauthorization":
		return "", jiraFailure("jira_pipes_needs_reauthorization", "Reconnect Jira in Integrations, then try again.")
	}
	return "", jiraFailure("jira_pipes_unavailable", "Jira isn't available right now. Contact support if this continues.")
}

// jiraRequest sends one request to path of the Atlassian API and decodes its answer into dest.
func (api *pipesAPI) jiraRequest(ctx context.Context, token, method, path string, input, dest any) error {
	var payload io.Reader
	if input != nil {
		raw, err := json.Marshal(input)
		if err != nil {
			return err
		}
		payload = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(ctx, method, jiraAPIURL+path, payload)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")
	if input != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	status, _, body, err := api.sendIntegration(req)
	if err != nil {
		return &trackerUnreachableError{jiraFailure(jiraRequestFailedCode, "Jira could not be reached.")}
	}
	if status < 200 || status >= 300 {
		return jiraStatusFailure(status, body)
	}
	if json.Unmarshal(body, dest) != nil {
		return jiraFailure(jiraRequestFailedCode, "Jira's answer could not be read.")
	}
	return nil
}

func jiraSitePath(siteID, path string) string {
	return "/ex/jira/" + url.PathEscape(siteID) + "/rest/api/3" + path
}

// jiraSites lists the sites the person let us use. The same list has their Confluence sites, which
// only differ in scopes.
func (api *pipesAPI) jiraSites(ctx context.Context, token string) ([]jiraSite, error) {
	var resources []jiraSite
	if err := api.jiraRequest(ctx, token, http.MethodGet, "/oauth/token/accessible-resources", nil, &resources); err != nil {
		return nil, err
	}
	sites := []jiraSite{}
	for _, site := range resources {
		isJira := slices.ContainsFunc(site.Scopes, func(scope string) bool { return strings.Contains(scope, "jira") })
		if isJira && !slices.ContainsFunc(sites, func(other jiraSite) bool { return other.ID == site.ID }) {
			sites = append(sites, site)
		}
	}
	return sites, nil
}

// listJiraProjects lists the projects in which the person may create issues, in all their sites.
func (api *pipesAPI) listJiraProjects(r *http.Request, actor pipesActor) (any, int, error) {
	token, err := api.jiraToken(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	projects, err := api.jiraProjects(r.Context(), token, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"projects": projects}, http.StatusOK, nil
}

func (api *pipesAPI) jiraProjects(ctx context.Context, token, organizationID string) ([]jiraProject, error) {
	sites, err := api.jiraSites(ctx, token)
	if err != nil {
		return nil, err
	}
	bySite := make([][]jiraProject, len(sites))
	failures := make([]error, len(sites))
	var group errgroup.Group
	group.SetLimit(jiraConcurrency)
	for i, site := range sites {
		group.Go(func() error {
			bySite[i], failures[i] = api.jiraSiteProjects(ctx, token, site)
			return nil
		})
	}
	_ = group.Wait()

	projects := slices.Concat(bySite...)
	// One site that is suspended or slow does not hide the others.
	if failure := cmp.Or(failures...); failure != nil {
		if len(projects) == 0 {
			return nil, failure
		}
		slog.WarnContext(ctx, "jira projects of a site not listed", "organization_id", organizationID, "error", failure)
	}
	if projects == nil {
		projects = []jiraProject{}
	}
	return projects, nil
}

func (api *pipesAPI) jiraSiteProjects(ctx context.Context, token string, site jiraSite) ([]jiraProject, error) {
	projects := []jiraProject{}
	for len(projects) < jiraProjectsMax {
		var page struct {
			Values []jiraProject `json:"values"`
			IsLast bool          `json:"isLast"`
		}
		query := url.Values{
			"action": {"create"}, "orderBy": {"name"},
			"startAt": {strconv.Itoa(len(projects))}, "maxResults": {strconv.Itoa(jiraPageSize)},
		}
		if err := api.jiraRequest(ctx, token, http.MethodGet, jiraSitePath(site.ID, "/project/search?"+query.Encode()), nil, &page); err != nil {
			return nil, err
		}
		for _, project := range page.Values {
			project.SiteID, project.SiteName = site.ID, site.Name
			projects = append(projects, project)
		}
		if page.IsLast || len(page.Values) == 0 {
			return projects, nil
		}
	}
	slog.WarnContext(ctx, "jira site has more projects than are listed", "listed", len(projects))
	return projects, nil
}

// createJiraQaFindingIssues files one Jira issue per open finding the person can reach.
func (api *pipesAPI) createJiraQaFindingIssues(r *http.Request, actor pipesActor) (any, int, error) {
	var body struct {
		jiraDestination
		FindingIDs []string `json:"findingIds"`
	}
	if !decodeDevToolsBody(r, &body) || !body.valid() || !validTrackerFindingIDs(body.FindingIDs) {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_jira_issue_payload", "Choose a Jira project and findings.")
	}
	return api.fileQaFindings(r, actor, jiraTracker, body.FindingIDs, api.jiraIssueCreator(actor, body.jiraDestination))
}

// createJiraQueryIssue files an open query in Jira, or answers with the issue it has.
func (api *pipesAPI) createJiraQueryIssue(r *http.Request, actor pipesActor) (any, int, error) {
	var body struct {
		jiraDestination
		ProjectID string `json:"projectId"`
		QueryID   string `json:"queryId"`
	}
	if !decodeDevToolsBody(r, &body) || !body.valid() || !isUUID36(body.QueryID) || body.ProjectID == "" {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_jira_issue_payload", "Choose a Jira project and a query.")
	}
	return api.fileQuery(r, actor, jiraTracker, body.ProjectID, body.QueryID, api.jiraIssueCreator(actor, body.jiraDestination))
}

type jiraDestination struct {
	SiteID        string `json:"siteId"`
	JiraProjectID string `json:"jiraProjectId"`
}

func (d jiraDestination) valid() bool {
	_, err := strconv.ParseUint(d.JiraProjectID, 10, 64)
	return err == nil && len(d.JiraProjectID) <= jiraProjectIDMax && d.SiteID != "" && len(d.SiteID) <= jiraSiteIDMax
}

func (api *pipesAPI) jiraIssueCreator(actor pipesActor, to jiraDestination) prepareIssueCreator {
	return func(ctx context.Context) (issueCreator, error) {
		token, err := api.jiraToken(ctx, actor)
		if err != nil {
			return nil, err
		}
		sites, err := api.jiraSites(ctx, token)
		if err != nil {
			return nil, err
		}
		i := slices.IndexFunc(sites, func(site jiraSite) bool { return site.ID == to.SiteID })
		if i < 0 {
			return nil, jiraFailure("jira_project_unavailable", "Your Jira connection doesn't reach this site.")
		}
		form, err := api.jiraIssueForm(ctx, token, to)
		if err != nil {
			return nil, err
		}
		return func(ctx context.Context, draft issueDraft) (*trackerIssue, error) {
			return api.createJiraIssue(ctx, token, sites[i], to.JiraProjectID, form, draft)
		}, nil
	}
}

// jiraIssueForm picks the first issue type that needs nothing we cannot fill. Projects choose their
// own issue types and required fields, so no single type works everywhere.
func (api *pipesAPI) jiraIssueForm(ctx context.Context, token string, to jiraDestination) (jiraIssueForm, error) {
	base := "/issue/createmeta/" + url.PathEscape(to.JiraProjectID) + "/issuetypes"
	types, err := jiraPages(ctx, api, token, jiraSitePath(to.SiteID, base), func(page jiraMetaPage) []jiraIssueType { return page.IssueTypes })
	if err != nil {
		return jiraIssueForm{}, err
	}
	// A subtask needs a parent, and the levels above 0 are epics.
	types = slices.DeleteFunc(types, func(t jiraIssueType) bool { return t.Subtask || t.HierarchyLevel != 0 })
	rank := func(t jiraIssueType) int {
		if i := slices.Index(jiraIssueTypeOrder, strings.ToLower(t.Name)); i >= 0 {
			return i
		}
		return len(jiraIssueTypeOrder)
	}
	slices.SortStableFunc(types, func(a, b jiraIssueType) int { return cmp.Compare(rank(a), rank(b)) })
	if len(types) == 0 {
		return jiraIssueForm{}, jiraFailure("jira_project_unavailable", "This Jira project has no issue type you can use.")
	}

	var missing []string
	for _, issueType := range types[:min(len(types), jiraIssueTypesTried)] {
		fields, err := jiraPages(ctx, api, token, jiraSitePath(to.SiteID, base+"/"+url.PathEscape(issueType.ID)), func(page jiraMetaPage) []jiraField { return page.Fields })
		if err != nil {
			return jiraIssueForm{}, err
		}
		form, needs := newJiraIssueForm(issueType.ID, fields)
		if len(needs) == 0 {
			return form, nil
		}
		if missing == nil {
			missing = needs
		}
	}
	return jiraIssueForm{}, &pipesError{
		status:  http.StatusBadRequest,
		code:    "jira_required_fields",
		message: "This Jira project requires fields that Hyperlocalise can't fill: " + strings.Join(missing, ", ") + ".",
		details: map[string]any{"fields": missing},
	}
}

// newJiraIssueForm also returns the names of the required fields that we cannot fill.
func newJiraIssueForm(typeID string, fields []jiraField) (jiraIssueForm, []string) {
	form := jiraIssueForm{typeID: typeID, priorityIDs: map[string]string{}}
	var needs []string
	for _, field := range fields {
		switch field.FieldID {
		case "description":
			form.hasDescription = true
		case "priority":
			for _, raw := range field.AllowedValues {
				var priority struct{ ID, Name string }
				if json.Unmarshal(raw, &priority) == nil && priority.ID != "" {
					form.priorityIDs[strings.ToLower(priority.Name)] = priority.ID
				}
			}
		}
		if field.Required && !field.HasDefaultValue && !jiraFilledFields[field.FieldID] {
			needs = append(needs, field.Name)
		}
	}
	return form, needs
}

// jiraMetaPage is a page of issue types, or of one type's fields.
type jiraMetaPage struct {
	IssueTypes []jiraIssueType `json:"issueTypes"`
	Fields     []jiraField     `json:"fields"`
	Total      int             `json:"total"`
}

func jiraPages[T any](ctx context.Context, api *pipesAPI, token, path string, itemsOf func(jiraMetaPage) []T) ([]T, error) {
	items := []T{}
	for {
		var page jiraMetaPage
		if err := api.jiraRequest(ctx, token, http.MethodGet, fmt.Sprintf("%s?startAt=%d&maxResults=%d", path, len(items), jiraPageSize), nil, &page); err != nil {
			return nil, err
		}
		found := itemsOf(page)
		items = append(items, found...)
		if len(found) == 0 || len(items) >= page.Total {
			return items, nil
		}
	}
}

func (api *pipesAPI) createJiraIssue(ctx context.Context, token string, site jiraSite, projectID string, form jiraIssueForm, draft issueDraft) (*trackerIssue, error) {
	fields := map[string]any{
		"project":   map[string]any{"id": projectID},
		"issuetype": map[string]any{"id": form.typeID},
		// Jira refuses a summary with line breaks.
		"summary": strings.Join(strings.Fields(draft.title), " "),
	}
	if form.hasDescription {
		fields["description"] = draft.atlassianDocument()
	}
	if id := form.priorityIDs[strings.ToLower(jiraPriorityNames[draft.priority])]; id != "" {
		fields["priority"] = map[string]any{"id": id}
	}
	var created struct {
		Key string `json:"key"`
	}
	if err := api.jiraRequest(ctx, token, http.MethodPost, jiraSitePath(site.ID, "/issue"), map[string]any{"fields": fields}, &created); err != nil {
		return nil, err
	}
	if created.Key == "" {
		return nil, jiraFailure(jiraRequestFailedCode, "Jira did not create the issue.")
	}
	return &trackerIssue{Identifier: created.Key, URL: strings.TrimRight(site.URL, "/") + "/browse/" + url.PathEscape(created.Key)}, nil
}

// atlassianDocument writes all but the title in Atlassian Document Format, which Jira's API takes
// instead of Markdown: https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/
func (d issueDraft) atlassianDocument() map[string]any {
	content := []map[string]any{}
	if d.text != "" {
		content = append(content, adfParagraph(adfLines(d.text)...))
	}
	fields := []map[string]any{}
	for i, field := range d.fields {
		if i > 0 {
			fields = append(fields, map[string]any{"type": "hardBreak"})
		}
		fields = append(fields, adfText(field.label+": ", "strong"))
		if field.text != "" {
			fields = append(fields, adfText(field.text))
		}
		for j, code := range field.codes {
			if j > 0 {
				fields = append(fields, adfText(" · "))
			}
			fields = append(fields, adfText(code, "code"))
		}
	}
	if len(fields) > 0 {
		content = append(content, adfParagraph(fields...))
	}
	for _, quote := range d.quotes {
		block := map[string]any{"type": "codeBlock"}
		// Jira refuses an empty text.
		if quote.text != "" {
			block["content"] = []map[string]any{adfText(truncateIssueText(quote.text, issueTextMax))}
		}
		content = append(content, adfParagraph(adfText(quote.label, "strong")), block)
	}
	if d.linkURL != "" {
		content = append(content, adfParagraph(adfLink(d.linkText, d.linkURL)))
	}
	return map[string]any{"type": "doc", "version": 1, "content": content}
}

func adfParagraph(content ...map[string]any) map[string]any {
	return map[string]any{"type": "paragraph", "content": content}
}

func adfText(text string, marks ...string) map[string]any {
	node := map[string]any{"type": "text", "text": text}
	if len(marks) > 0 {
		list := []map[string]any{}
		for _, mark := range marks {
			list = append(list, map[string]any{"type": mark})
		}
		node["marks"] = list
	}
	return node
}

func adfLines(text string) []map[string]any {
	nodes := []map[string]any{}
	for i, line := range strings.Split(text, "\n") {
		if i > 0 {
			nodes = append(nodes, map[string]any{"type": "hardBreak"})
		}
		if line != "" {
			nodes = append(nodes, adfLinkedText(line)...)
		}
	}
	return nodes
}

func adfLink(text, address string) map[string]any {
	node := adfText(text)
	node["marks"] = []map[string]any{{"type": "link", "attrs": map[string]any{"href": address}}}
	return node
}

// jiraWebAddress leaves out the punctuation that ends a sentence or closes a bracket.
var jiraWebAddress = regexp.MustCompile(`https?://[^\s<>"]*[^\s<>".,:;!?)\]}\x27]`)

// adfLinkedText makes links of web addresses, which Jira shows as plain text otherwise.
func adfLinkedText(line string) []map[string]any {
	nodes := []map[string]any{}
	end := 0
	for _, match := range jiraWebAddress.FindAllStringIndex(line, -1) {
		if match[0] > end {
			nodes = append(nodes, adfText(line[end:match[0]]))
		}
		nodes = append(nodes, adfLink(line[match[0]:match[1]], line[match[0]:match[1]]))
		end = match[1]
	}
	if end < len(line) {
		nodes = append(nodes, adfText(line[end:]))
	}
	return nodes
}
