package tmscatalog

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
)

// crowdinCroqlMaxLength caps an encoded filter: gateways refuse URLs near 8KB.
const crowdinCroqlMaxLength = 4000

// crowdinUntranslatedFirst are the statuses an untranslated-first list walks, in order.
var crowdinUntranslatedFirst = []string{"untranslated", "needs_review", "reviewed"}

var crowdinQAIssueTypes = []string{
	"empty_translation", "translation_length", "tags_mismatch", "spaces_mismatch", "variables_mismatch",
	"punctuation_mismatch", "character_case_mismatch", "special_characters_mismatch", "incorrect_translation",
	"spelling", "icu_syntax", "terms", "duplicate_translation", "ftl_syntax", "android_syntax",
	"numbers_mismatch", "ai", "outdated_translation", "mdx_syntax", "custom",
}

func croqlString(value string) string {
	return `"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(value) + `"`
}

func croqlFits(croql string) bool { return len(encodeURIComponent(croql)) <= crowdinCroqlMaxLength }

// crowdinStringsCroql is the CroQL for a query, empty when it filters nothing.
// status narrows it to one of crowdinUntranslatedFirst.
func crowdinStringsCroql(query StringListQuery, fileIDs []int, status string) string {
	parts := []string{}
	files := make([]string, len(fileIDs))
	for i, id := range fileIDs {
		files[i] = "id of file = " + strconv.Itoa(id)
	}
	switch len(files) {
	case 0:
	case 1:
		parts = append(parts, files[0])
	default:
		parts = append(parts, "("+strings.Join(files, " or ")+")")
	}
	if search := strings.TrimSpace(query.Search); search != "" {
		parts = append(parts, fmt.Sprintf("(identifier contains %[1]s or text contains %[1]s)", croqlString(search)))
	}
	language := crowdinLanguageCroql("language = @language:" + croqlString(query.Locale))
	if query.Filter == "needs_review" && query.withQueries() {
		// On its own this status leaves strings with a query out; asked for together, they stay.
		parts = append(parts, language.status(query.Filter))
	} else {
		parts = append(parts, language.queueFilter(query.Filter, query.Qualifier)...)
	}
	if query.Advanced != nil {
		parts = append(parts, language.advancedFilter(*query.Advanced)...)
	}
	if status != "" && status != query.Filter {
		parts = append(parts, language.status(status))
	}
	return strings.Join(parts, " and ")
}

// crowdinLanguageCroql is the predicate that picks the target language.
type crowdinLanguageCroql string

func (l crowdinLanguageCroql) count(predicate, comparison string) string {
	return fmt.Sprintf("count of languages summary where (%s and %s) %s", string(l), predicate, comparison)
}

func (l crowdinLanguageCroql) some(predicate string) string { return l.count(predicate, "> 0") }

func (l crowdinLanguageCroql) none(predicate string) string { return l.count(predicate, "= 0") }

func (l crowdinLanguageCroql) status(status string) string {
	switch status {
	case "untranslated":
		return l.none("is translated")
	case "needs_review":
		return l.some("is translated and not is approved")
	default:
		return l.some("is approved")
	}
}

func (l crowdinLanguageCroql) qa(issueType string) string {
	if slices.Contains(crowdinQAIssueTypes, issueType) {
		return l.some("has " + strings.ReplaceAll(issueType, "_", " ") + " qa issues")
	}
	return l.some("has qa issues")
}

func (l crowdinLanguageCroql) queueFilter(filter, qualifier string) []string {
	switch filter {
	case "untranslated":
		// Hidden strings are withheld from translators, so they are not work left to do.
		return []string{l.status(filter), "not is hidden"}
	case "needs_review":
		return []string{l.status(filter), "count of comments where (has unresolved issue) = 0"}
	case "reviewed":
		return []string{l.status(filter)}
	case "has_issues":
		if qualifier == "" {
			return []string{"count of comments where (has unresolved issue) > 0"}
		}
		return []string{fmt.Sprintf("count of comments where (has unresolved issue and issueType = %s) > 0", croqlString(qualifier))}
	case "hidden":
		return []string{"is hidden"}
	case "not_hidden":
		return []string{"not is hidden"}
	case "qa_issues":
		return []string{l.qa(qualifier)}
	case "machine_translated":
		if slices.Contains([]string{"tm", "mt", "ai"}, qualifier) {
			return []string{l.some("is translated by " + qualifier)}
		}
		return []string{l.some("is auto translated")}
	case "with_comments":
		return []string{"count of comments > 0"}
	default:
		return nil
	}
}

func (l crowdinLanguageCroql) advancedFilter(filter StringFilter) []string {
	parts := []string{}
	add := func(part string) {
		if part != "" {
			parts = append(parts, part)
		}
	}
	add(croqlDays("added", filter.AddedFrom, filter.AddedTo))
	add(croqlDays("updated", filter.UpdatedFrom, filter.UpdatedTo))
	parts = append(parts, croqlLabels(filter)...)
	add(map[string]string{
		"plain": "type is plain", "plural": "type is plural", "icu": "type is icu", "asset": "type is asset",
	}[filter.StringType])
	add(map[string]string{
		"translated":           l.some("is translated"),
		"untranslated":         l.none("is translated"),
		"partially_translated": l.some("is partially translated"),
	}[filter.TranslationStatus])
	add(map[string]string{
		"approved":           l.some("is approved"),
		"not_approved":       l.some("not is approved"),
		"partially_approved": l.some("is partially approved"),
	}[filter.ApprovalStatus])
	add(map[string]string{"with": l.qa(filter.QAIssueType), "without": l.none("has qa issues")}[filter.QAIssues])
	add(map[string]string{"with": "count of comments > 0", "without": "count of comments = 0"}[filter.Comments])
	add(map[string]string{"with": "count of screenshots > 0", "without": "count of screenshots = 0"}[filter.Screenshots])
	add(map[string]string{"hidden": "is hidden", "visible": "not is hidden"}[filter.Visibility])
	for _, quick := range [][2]string{{"has_issues", filter.Queries}, {"machine_translated", filter.MachineTranslated}} {
		if quick[1] != "" {
			parts = append(parts, l.queueFilter(quick[0], strings.TrimPrefix(quick[1], anyQualifier))...)
		}
	}
	return parts
}

func croqlDays(field, from, to string) string {
	start, end := "'"+from+" 00:00:00'", "'"+to+" 23:59:59'"
	switch {
	case from != "" && to != "":
		return field + " between " + start + " and " + end
	case from != "":
		return field + " >= " + start
	case to != "":
		return field + " <= " + end
	default:
		return ""
	}
}

func croqlLabels(filter StringFilter) []string {
	parts := []string{}
	if filter.WithoutLabels {
		parts = append(parts, "count of labels = 0")
	}
	if ids := croqlLabelIDs(filter.IncludeLabelIDs); len(ids) > 0 {
		if filter.IncludeLabelMode == "include_any" {
			parts = append(parts, "count of labels where ("+strings.Join(ids, " or ")+") > 0")
		} else {
			parts = append(parts, croqlHasLabels(ids)...)
		}
	}
	if ids := croqlLabelIDs(filter.ExcludeLabelIDs); len(ids) > 0 {
		if filter.ExcludeLabelMode == "exclude_any" {
			parts = append(parts, "count of labels where ("+strings.Join(ids, " or ")+") = 0")
		} else {
			parts = append(parts, "not ("+strings.Join(croqlHasLabels(ids), " and ")+")")
		}
	}
	return parts
}

func croqlLabelIDs(ids []string) []string {
	out := []string{}
	for _, value := range ids {
		if id, err := strconv.Atoi(value); err == nil && id > 0 {
			out = append(out, "id = "+strconv.Itoa(id))
		}
	}
	return out
}

func croqlHasLabels(ids []string) []string {
	out := make([]string, len(ids))
	for i, id := range ids {
		out[i] = "count of labels where (" + id + ") > 0"
	}
	return out
}
