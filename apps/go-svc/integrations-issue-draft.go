package main

import (
	"net/url"
	"os"
	"strings"
	"unicode/utf16"
)

// issuePriority has Linear's numbers. The zero value leaves the priority to the tracker.
type issuePriority int

const (
	issuePriorityUrgent issuePriority = 1
	issuePriorityHigh   issuePriority = 2
	issuePriorityMedium issuePriority = 3
	issuePriorityLow    issuePriority = 4
)

var issuePriorityBySeverity = map[string]issuePriority{"error": issuePriorityHigh, "warning": issuePriorityMedium}

// issueDraft is what an issue says, before it is written in a tracker's own format.
type issueDraft struct {
	title, text string
	fields      []issueDraftField
	quotes      []issueDraftQuote
	// linkURL is empty when the app's address is unknown.
	linkText, linkURL string
	priority          issuePriority
}

// issueDraftField has text, or codes such as a file path and a key.
type issueDraftField struct {
	label, text string
	codes       []string
}

type issueDraftQuote struct{ label, text string }

// markdown writes all but the title.
func (d issueDraft) markdown() string {
	blocks := []string{}
	if d.text != "" {
		blocks = append(blocks, d.text)
	}
	fields := []string{}
	for _, field := range d.fields {
		value := field.text
		if len(field.codes) > 0 {
			value = "`" + strings.Join(field.codes, "` · `") + "`"
		}
		fields = append(fields, "**"+field.label+":** "+value)
	}
	if len(fields) > 0 {
		blocks = append(blocks, strings.Join(fields, "\n"))
	}
	for _, quote := range d.quotes {
		blocks = append(blocks, "**"+quote.label+"**\n"+issueFence(quote.text))
	}
	if d.linkURL != "" {
		blocks = append(blocks, "["+d.linkText+"]("+d.linkURL+")")
	}
	return strings.Join(blocks, "\n\n")
}

// draftQaFindingIssue writes the issue. qaPageURL is empty when the app's address is unknown.
func draftQaFindingIssue(finding trackerQaFinding, qaPageURL string) issueDraft {
	location := []string{finding.key}
	if finding.sourcePath != nil && *finding.sourcePath != "" {
		location = []string{*finding.sourcePath, finding.key}
	}
	checkType := strings.TrimSpace(strings.ReplaceAll(finding.checkType, "_", " "))
	if checkType != "" {
		checkType = strings.ToUpper(checkType[:1]) + checkType[1:]
	}
	return issueDraft{
		title: truncateIssueText(checkType+" in "+finding.targetLocale+": "+finding.key, issueTitleMax),
		text:  truncateIssueText(finding.message, issueTextMax),
		fields: []issueDraftField{
			{label: "Project", text: finding.projectName},
			{label: "String", codes: location},
			{label: "Language", text: finding.targetLocale},
			{label: "Severity", text: finding.severity},
		},
		quotes:   []issueDraftQuote{{"Source", finding.sourceText}, {"Translation", finding.targetText}},
		linkText: "Open QA in Hyperlocalise",
		linkURL:  qaPageURL,
		priority: issuePriorityBySeverity[finding.severity],
	}
}

// projectPageURL is empty when the app's address is unknown.
func projectPageURL(organizationSlug, projectID, page string) string {
	origin := strings.TrimRight(strings.TrimSpace(os.Getenv("HYPERLOCALISE_PUBLIC_APP_URL")), "/")
	if origin == "" || organizationSlug == "" {
		return ""
	}
	return origin + "/org/" + url.PathEscape(organizationSlug) + "/projects/" + url.PathEscape(projectID) + page
}

// truncateIssueText counts UTF-16 units, the way the trackers and the browser measure text.
func truncateIssueText(value string, limit int) string {
	if utf16Length(value) <= limit {
		return value
	}
	units := 0
	for i, r := range value {
		units += utf16.RuneLen(r)
		if units > limit-1 {
			return value[:i] + "…"
		}
	}
	return value
}

// issueFence keeps translated text from closing the fence it is quoted in.
func issueFence(value string) string {
	return "```\n" + strings.ReplaceAll(truncateIssueText(value, issueTextMax), "```", "ʼʼʼ") + "\n```"
}
