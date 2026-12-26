package memoryinterchange

import "fmt"

// maxIssuesPerCode caps the diagnostics a parser reports for one problem; one summary covers the
// rest. A file can repeat the same problem on every unit, and each diagnostic is stored.
const maxIssuesPerCode = 1000

// issueList collects parser diagnostics and caps the repeated ones.
type issueList struct {
	issues  []Issue
	counts  map[string]int
	omitted []Issue
}

func (l *issueList) add(severity, code, message string, unitIndex int) {
	issue := Issue{Severity: severity, Code: code, Message: message}
	if unitIndex > 0 {
		issue.UnitIndex = &unitIndex
	}
	l.addIssue(issue)
}

func (l *issueList) addIssue(issue Issue) {
	if l.counts == nil {
		l.counts = map[string]int{}
	}
	l.counts[issue.Code]++
	switch count := l.counts[issue.Code]; {
	case count <= maxIssuesPerCode:
		l.issues = append(l.issues, issue)
	case count == maxIssuesPerCode+1:
		l.omitted = append(l.omitted, Issue{Severity: issue.Severity, Code: issue.Code})
	}
}

func (l *issueList) result() []Issue {
	issues := l.issues
	for _, issue := range l.omitted {
		issue.Units = l.counts[issue.Code] - maxIssuesPerCode
		issue.Message = fmt.Sprintf("%d more units have the same problem.", issue.Units)
		issues = append(issues, issue)
	}
	return issues
}
