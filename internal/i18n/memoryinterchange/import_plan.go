package memoryinterchange

import (
	"fmt"
	"strings"
)

// ExistingEntry is a minimal row snapshot used when planning import actions.
type ExistingEntry struct {
	ID          string
	ExternalKey *string
	// TargetText is the entry's current translation. It tells a skip that keeps a different
	// translation apart from one that would change nothing.
	TargetText string
	// SourceLocale, SourceText and ReviewStatus tell an update that changes the entry apart from
	// one that writes the same values again. Only the summary reads them.
	SourceLocale string
	SourceText   string
	ReviewStatus string
}

type ImportAction string

const (
	ImportActionCreate  ImportAction = "create"
	ImportActionUpdate  ImportAction = "update"
	ImportActionVariant ImportAction = "variant"
	ImportActionSkip    ImportAction = "skip"
)

// ImportSkipReason says why a unit was skipped. Only IMPORT_SKIP_REASON_SOURCE_EXISTS gets a
// diagnostic for each unit; the summary and the change report hold them all.
type ImportSkipReason string

const (
	// IMPORT_SKIP_REASON_SOURCE_EXISTS: in add mode, an existing entry holds the unit's source with
	// a different translation, so the unit's translation is not imported.
	IMPORT_SKIP_REASON_SOURCE_EXISTS ImportSkipReason = "source_exists"
	// SkipReasonUnchanged: the memory already holds the unit's source with the same translation.
	SkipReasonUnchanged ImportSkipReason = "unchanged"
	// SkipReasonRepeated: an earlier unit of the same file has the same source or key.
	SkipReasonRepeated ImportSkipReason = "repeated_in_file"
	// SkipReasonKeyConflict: the unit's key belongs to one entry and its source to another.
	SkipReasonKeyConflict ImportSkipReason = "key_conflict"
	// SkipReasonLocaleSkipped: the person importing chose to leave the unit's language out.
	SkipReasonLocaleSkipped ImportSkipReason = "locale_skipped"
	// SkipReasonSameLocale: the source and target languages were mapped to the same locale.
	SkipReasonSameLocale ImportSkipReason = "same_locale"
	// SkipReasonOverLimit: the file holds more units than one import reads.
	SkipReasonOverLimit ImportSkipReason = "over_limit"
)

// IMPORT_ISSUE_CODE_SOURCE_EXISTS is the diagnostic code for IMPORT_SKIP_REASON_SOURCE_EXISTS.
const IMPORT_ISSUE_CODE_SOURCE_EXISTS = "source_exists_with_different_translation"

// MAX_SOURCE_EXISTS_ISSUES caps the per-unit diagnostics one import writes for skipped
// translations; one summary diagnostic covers the rest.
const MAX_SOURCE_EXISTS_ISSUES = 1000

type PlannedImport struct {
	Candidate  Candidate
	Action     ImportAction
	ExistingID string
	SkipReason ImportSkipReason
	// SkipLocale is the file language left out, for SkipReasonLocaleSkipped.
	SkipLocale string
	// Existing is the entry that the unit updates or that kept it out, when there is one.
	Existing *ExistingEntry
}

// SourceLookupKey matches the web importer's sourceKey() tuple.
func SourceLookupKey(sourceLocale, targetLocale, sourceText string) string {
	return sourceLocale + "\x00" + targetLocale + "\x00" + NormalizeSourceText(sourceText)
}

// CandidateContextKey is the memory_entries.context_key an imported unit gets: imports store the
// unit's context in metadata.context and its string key, when the file has one, in
// metadata.segmentKey.
func CandidateContextKey(candidate Candidate) string {
	return ContextKey(strings.TrimSpace(candidate.SegmentKey), strings.TrimSpace(candidate.Context))
}

// EntryLookupKey identifies a memory unit the way the unique index does. A unit without context
// gets the plain SourceLookupKey, so imports without context plan exactly as before.
func EntryLookupKey(sourceLocale, targetLocale, normalizedSourceText, contextKey string) string {
	key := sourceLocale + "\x00" + targetLocale + "\x00" + normalizedSourceText
	if contextKey != "" {
		key += "\x00" + contextKey
	}
	return key
}

// CandidateLookupKey is EntryLookupKey for an imported unit.
func CandidateLookupKey(candidate Candidate) string {
	return EntryLookupKey(candidate.SourceLocale, candidate.TargetLocale, NormalizeSourceText(candidate.SourceText), CandidateContextKey(candidate))
}

// PlanImportActions plans an add-mode import. It mirrors planImportActions from the removed
// inline importer.
func PlanImportActions(
	candidates []Candidate,
	existingByExternalKey map[string]ExistingEntry,
	existingBySourceKey map[string]ExistingEntry,
) []PlannedImport {
	return PlanImportActionsWithMode(candidates, existingByExternalKey, existingBySourceKey, IMPORT_CONFLICT_MODE_ADD)
}

// PlanImportActionsWithMode plans an import. In add mode a unit whose source an existing entry
// already holds is skipped, unless the unit's external key (TMX tuid) identifies that entry. An
// entry without a key gets the unit's key if it has the same translation. In overwrite mode the
// unit updates that entry instead. Either way, a source repeated within the same file is imported
// once.
func PlanImportActionsWithMode(
	candidates []Candidate,
	existingByExternalKey map[string]ExistingEntry,
	existingBySourceKey map[string]ExistingEntry,
	conflictMode string,
) []PlannedImport {
	overwrite := conflictMode == IMPORT_CONFLICT_MODE_OVERWRITE
	overwritten := map[string]struct{}{}
	planned := make([]PlannedImport, 0, len(candidates))
	reservedExternal := make(map[string]struct{}, len(existingByExternalKey))
	for key := range existingByExternalKey {
		reservedExternal[key] = struct{}{}
	}
	owners := newSourceKeyOwners(len(existingBySourceKey))
	for key, entry := range existingBySourceKey {
		if entry.ID != "" {
			owners.assign(key, entry.ID)
		}
	}

	for _, candidate := range candidates {
		nextSourceKey := CandidateLookupKey(candidate)
		if candidate.ExternalKey != nil && *candidate.ExternalKey != "" && hasKey(reservedExternal, *candidate.ExternalKey) {
			existing := existingByExternalKey[*candidate.ExternalKey]
			if existing.ID == "" {
				planned = append(planned, PlannedImport{Candidate: candidate, Action: ImportActionSkip, SkipReason: SkipReasonRepeated})
				continue
			}
			if owners.takenByOther(nextSourceKey, existing.ID) {
				reason := SkipReasonKeyConflict
				if owners.byKey[nextSourceKey] == "" {
					reason = SkipReasonRepeated
				}
				planned = append(planned, PlannedImport{Candidate: candidate, Action: ImportActionSkip, SkipReason: reason, Existing: &existing})
				continue
			}
			owners.release(existing.ID)
			planned = append(planned, PlannedImport{Candidate: candidate, Action: ImportActionUpdate, ExistingID: existing.ID, Existing: &existing})
			owners.assign(nextSourceKey, existing.ID)
			continue
		}
		if owners.takenByOther(nextSourceKey, "") {
			existing := existingBySourceKey[nextSourceKey]
			ownerID := owners.byKey[nextSourceKey]
			// An entry with no key of its own takes the unit's, but only for the same translation: add
			// mode never changes a text the unit's key does not identify.
			if candidate.ExternalKey != nil && *candidate.ExternalKey != "" && ownerID != "" && existing.ID != "" && existing.ID == ownerID && existing.TargetText == candidate.TargetText && (existing.ExternalKey == nil || strings.TrimSpace(*existing.ExternalKey) == "") {
				planned = append(planned, PlannedImport{Candidate: candidate, Action: ImportActionUpdate, ExistingID: existing.ID, Existing: &existing})
				reservedExternal[*candidate.ExternalKey] = struct{}{}
				continue
			}
			if overwrite && ownerID != "" && existing.ID == ownerID && !hasKey(overwritten, ownerID) {
				overwritten[ownerID] = struct{}{}
				if candidate.ExternalKey != nil && *candidate.ExternalKey != "" {
					if existing.ExternalKey != nil && strings.TrimSpace(*existing.ExternalKey) != "" && *existing.ExternalKey != *candidate.ExternalKey {
						// The entry already has another tool's key: keep it rather than re-keying.
						candidate.ExternalKey = nil
					} else {
						reservedExternal[*candidate.ExternalKey] = struct{}{}
					}
				}
				planned = append(planned, PlannedImport{Candidate: candidate, Action: ImportActionUpdate, ExistingID: existing.ID, Existing: &existing})
				continue
			}
			skip := PlannedImport{Candidate: candidate, Action: ImportActionSkip, SkipReason: SkipReasonRepeated}
			if ownerID != "" && existing.ID == ownerID && !hasKey(overwritten, ownerID) {
				skip.Existing = &existing
				skip.SkipReason = SkipReasonUnchanged
				if existing.TargetText != candidate.TargetText {
					skip.SkipReason = IMPORT_SKIP_REASON_SOURCE_EXISTS
				}
			}
			planned = append(planned, skip)
			continue
		}
		owners.assign(nextSourceKey, "")
		if candidate.ExternalKey != nil && *candidate.ExternalKey != "" {
			reservedExternal[*candidate.ExternalKey] = struct{}{}
		}
		action := ImportActionCreate
		if candidate.IsVariant {
			action = ImportActionVariant
		}
		planned = append(planned, PlannedImport{Candidate: candidate, Action: action})
	}

	return planned
}

func hasKey(set map[string]struct{}, key string) bool {
	_, ok := set[key]
	return ok
}

// sourceKeyOwners tracks which existing entry owns each source key. A key owned
// by "" was claimed by a row created earlier in the same import.
//
// keysByEntry indexes the keys each entry was assigned so that release does not
// scan every key: an import updating n entries by external key would otherwise
// cost O(n * keys). A key only changes owner after release has cleared it, so
// the index never lists a key another entry owns; release still checks
// ownership before deleting so a future caller cannot free someone else's key.
type sourceKeyOwners struct {
	byKey       map[string]string
	keysByEntry map[string][]string
}

func newSourceKeyOwners(capacity int) *sourceKeyOwners {
	return &sourceKeyOwners{
		byKey:       make(map[string]string, capacity),
		keysByEntry: make(map[string][]string, capacity),
	}
}

func (o *sourceKeyOwners) assign(key, entryID string) {
	o.byKey[key] = entryID
	if entryID != "" {
		o.keysByEntry[entryID] = append(o.keysByEntry[entryID], key)
	}
}

func (o *sourceKeyOwners) takenByOther(key, exceptEntryID string) bool {
	owner, ok := o.byKey[key]
	if !ok {
		return false
	}
	if exceptEntryID != "" && owner == exceptEntryID {
		return false
	}
	return true
}

// release frees every source key entryID owns.
func (o *sourceKeyOwners) release(entryID string) {
	for _, key := range o.keysByEntry[entryID] {
		if o.byKey[key] == entryID {
			delete(o.byKey, key)
		}
	}
	delete(o.keysByEntry, entryID)
}

// CountPlannedImportActions returns report counters for a dry-run plan.
func CountPlannedImportActions(planned []PlannedImport) (created, updated, variantCreated, skipped int) {
	for _, item := range planned {
		switch item.Action {
		case ImportActionCreate:
			created++
		case ImportActionUpdate:
			updated++
		case ImportActionVariant:
			variantCreated++
		case ImportActionSkip:
			skipped++
		}
	}
	return created, updated, variantCreated, skipped
}

// SourceExistsIssue is the warning for a unit whose translation an add-mode import did not
// import because the memory already holds a different translation of its source.
func SourceExistsIssue(candidate Candidate) Issue {
	unitIndex := candidate.UnitIndex
	return Issue{
		Severity:  "warning",
		Code:      IMPORT_ISSUE_CODE_SOURCE_EXISTS,
		Message:   "The memory already has a different translation of this source, so this one was not imported. Import with overwrite to replace it.",
		UnitIndex: &unitIndex,
		Tuid:      candidate.Tuid,
	}
}

// SourceExistsSummaryIssue covers the skipped translations past MAX_SOURCE_EXISTS_ISSUES.
func SourceExistsSummaryIssue(omitted int) Issue {
	return Issue{
		Units:    omitted,
		Severity: "warning",
		Code:     IMPORT_ISSUE_CODE_SOURCE_EXISTS,
		Message:  fmt.Sprintf("%d more units were not imported because the memory already has a different translation of their source. Import with overwrite to replace them.", omitted),
	}
}

// SourceExistsIssues returns a warning for each planned unit skipped with
// IMPORT_SKIP_REASON_SOURCE_EXISTS, at most MAX_SOURCE_EXISTS_ISSUES of them plus a summary.
func SourceExistsIssues(planned []PlannedImport) []Issue {
	issues := []Issue{}
	omitted := 0
	for _, item := range planned {
		if item.SkipReason != IMPORT_SKIP_REASON_SOURCE_EXISTS {
			continue
		}
		if len(issues) < MAX_SOURCE_EXISTS_ISSUES {
			issues = append(issues, SourceExistsIssue(item.Candidate))
		} else {
			omitted++
		}
	}
	if omitted > 0 {
		issues = append(issues, SourceExistsSummaryIssue(omitted))
	}
	return issues
}
