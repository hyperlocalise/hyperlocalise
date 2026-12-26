package memoryinterchange

import "testing"

func strPtr(value string) *string { return &value }

func candidateImportPlan(overrides Candidate) Candidate {
	base := Candidate{
		SourceLocale: "en-US",
		TargetLocale: "fr-FR",
		MatchScore:   100,
		UnitIndex:    0,
	}
	if overrides.SourceLocale != "" {
		base.SourceLocale = overrides.SourceLocale
	}
	if overrides.TargetLocale != "" {
		base.TargetLocale = overrides.TargetLocale
	}
	if overrides.SourceText != "" {
		base.SourceText = overrides.SourceText
	}
	if overrides.TargetText != "" {
		base.TargetText = overrides.TargetText
	}
	if overrides.ExternalKey != nil {
		base.ExternalKey = overrides.ExternalKey
	}
	if overrides.Tuid != nil {
		base.Tuid = overrides.Tuid
	}
	if overrides.UnitIndex != 0 {
		base.UnitIndex = overrides.UnitIndex
	}
	base.IsVariant = overrides.IsVariant
	return base
}

func TestPlanImportActionsDuplicateTuidInFile(t *testing.T) {
	first := candidateImportPlan(Candidate{
		SourceText:  "Hello",
		TargetText:  "Bonjour",
		ExternalKey: strPtr("tmx:dup-1:fr-FR"),
		Tuid:        strPtr("dup-1"),
	})
	second := candidateImportPlan(Candidate{
		SourceText:  "Hello again",
		TargetText:  "Bonjour encore",
		ExternalKey: strPtr("tmx:dup-1:fr-FR"),
		Tuid:        strPtr("dup-1"),
		UnitIndex:   1,
	})

	planned := PlanImportActions([]Candidate{first, second}, map[string]ExistingEntry{}, map[string]ExistingEntry{})
	if len(planned) != 2 || planned[0].Action != ImportActionCreate || planned[1].Action != ImportActionSkip {
		t.Fatalf("PlanImportActions() = %+v, want create then skip", planned)
	}
}

func TestPlanImportActionsSkipsExternalKeyUpdateSourceCollision(t *testing.T) {
	next := candidateImportPlan(Candidate{
		SourceText:  "Hello",
		TargetText:  "Salut",
		ExternalKey: strPtr("tmx:existing-1:fr-FR"),
		Tuid:        strPtr("existing-1"),
	})
	collisionKey := SourceLookupKey("en-US", "fr-FR", "Hello")
	existingByExternalKey := map[string]ExistingEntry{
		"tmx:existing-1:fr-FR": {ID: "entry-1", ExternalKey: strPtr("tmx:existing-1:fr-FR")},
	}
	existingBySourceKey := map[string]ExistingEntry{
		collisionKey: {ID: "entry-2", ExternalKey: strPtr("tmx:other:fr-FR")},
	}

	planned := PlanImportActions([]Candidate{next}, existingByExternalKey, existingBySourceKey)
	if len(planned) != 1 || planned[0].Action != ImportActionSkip {
		t.Fatalf("PlanImportActions() = %+v, want skip on source collision", planned)
	}
}

func TestPlanImportActionsUpdatesExistingExternalKey(t *testing.T) {
	next := candidateImportPlan(Candidate{
		SourceText:  "Hello",
		TargetText:  "Salut",
		ExternalKey: strPtr("tmx:existing-1:fr-FR"),
		Tuid:        strPtr("existing-1"),
	})
	existingByExternalKey := map[string]ExistingEntry{
		"tmx:existing-1:fr-FR": {ID: "entry-1", ExternalKey: strPtr("tmx:existing-1:fr-FR")},
	}

	planned := PlanImportActions([]Candidate{next}, existingByExternalKey, map[string]ExistingEntry{})
	if len(planned) != 1 || planned[0].Action != ImportActionUpdate || planned[0].ExistingID != "entry-1" {
		t.Fatalf("PlanImportActions() = %+v, want update entry-1", planned)
	}
}

func TestPlanImportActionsAttachesExternalKeyToSourceMatch(t *testing.T) {
	next := candidateImportPlan(Candidate{
		SourceText:  "Hello",
		TargetText:  "Bonjour",
		ExternalKey: strPtr("tmx:attach-1:fr-FR"),
		Tuid:        strPtr("attach-1"),
	})
	sourceKey := SourceLookupKey("en-US", "fr-FR", "Hello")
	existingBySourceKey := map[string]ExistingEntry{
		sourceKey: {ID: "entry-2", ExternalKey: nil, TargetText: "Bonjour"},
	}

	planned := PlanImportActions([]Candidate{next}, map[string]ExistingEntry{}, existingBySourceKey)
	if len(planned) != 1 || planned[0].Action != ImportActionUpdate || planned[0].ExistingID != "entry-2" {
		t.Fatalf("PlanImportActions() = %+v, want update entry-2", planned)
	}
}

// HL-2117: a unit's key must not replace a translation someone wrote in the memory.
func TestPlanImportActionsKeepsDifferentTranslationWithoutExternalKey(t *testing.T) {
	next := candidateImportPlan(Candidate{
		SourceText:  "Hello",
		TargetText:  "Salut",
		ExternalKey: strPtr("tmx:attach-1:fr-FR"),
		Tuid:        strPtr("attach-1"),
	})
	existingBySourceKey := map[string]ExistingEntry{
		SourceLookupKey("en-US", "fr-FR", "Hello"): {ID: "entry-2", TargetText: "Bonjour"},
	}

	planned := PlanImportActions([]Candidate{next}, map[string]ExistingEntry{}, existingBySourceKey)
	if len(planned) != 1 || planned[0].Action != ImportActionSkip || planned[0].SkipReason != IMPORT_SKIP_REASON_SOURCE_EXISTS {
		t.Fatalf("PlanImportActions() = %+v, want a reported skip", planned)
	}

	planned = PlanImportActionsWithMode([]Candidate{next}, map[string]ExistingEntry{}, existingBySourceKey, IMPORT_CONFLICT_MODE_OVERWRITE)
	if len(planned) != 1 || planned[0].Action != ImportActionUpdate || planned[0].ExistingID != "entry-2" {
		t.Fatalf("PlanImportActionsWithMode(overwrite) = %+v, want update entry-2", planned)
	}
}

func TestPlanImportActionsSkipsSourceDuplicateWithExternalKey(t *testing.T) {
	next := candidateImportPlan(Candidate{
		SourceText: "Hello",
		TargetText: "Bonjour",
	})
	sourceKey := SourceLookupKey("en-US", "fr-FR", "Hello")
	existingBySourceKey := map[string]ExistingEntry{
		sourceKey: {ID: "entry-3", ExternalKey: strPtr("tmx:other:fr-FR")},
	}

	planned := PlanImportActions([]Candidate{next}, map[string]ExistingEntry{}, existingBySourceKey)
	if len(planned) != 1 || planned[0].Action != ImportActionSkip {
		t.Fatalf("PlanImportActions() = %+v, want skip", planned)
	}
}

func TestPlanImportActionsVariantCreate(t *testing.T) {
	next := candidateImportPlan(Candidate{
		SourceText:  "Hello",
		TargetText:  "Bonjour alt",
		ExternalKey: strPtr("tmx:var-1:fr-FR"),
		Tuid:        strPtr("var-1"),
		IsVariant:   true,
	})

	planned := PlanImportActions([]Candidate{next}, map[string]ExistingEntry{}, map[string]ExistingEntry{})
	if len(planned) != 1 || planned[0].Action != ImportActionVariant {
		t.Fatalf("PlanImportActions() = %+v, want variant", planned)
	}
}

func TestPlanImportActionsReportsSkippedDifferentTranslation(t *testing.T) {
	changed := candidateImportPlan(Candidate{SourceText: "Save", TargetText: "Sauvegarder", UnitIndex: 1, Tuid: strPtr("tu-1")})
	same := candidateImportPlan(Candidate{SourceText: "Open", TargetText: "Ouvrir", UnitIndex: 2})
	repeated := candidateImportPlan(Candidate{SourceText: "New", TargetText: "Nouveau", UnitIndex: 3})
	repeatedAgain := candidateImportPlan(Candidate{SourceText: "New", TargetText: "Neuf", UnitIndex: 4})
	existingBySource := map[string]ExistingEntry{
		SourceLookupKey("en-US", "fr-FR", "Save"): {ID: "save", TargetText: "Enregistrer"},
		SourceLookupKey("en-US", "fr-FR", "Open"): {ID: "open", TargetText: "Ouvrir"},
	}

	planned := PlanImportActions([]Candidate{changed, same, repeated, repeatedAgain}, map[string]ExistingEntry{}, existingBySource)

	wantReasons := []ImportSkipReason{IMPORT_SKIP_REASON_SOURCE_EXISTS, SkipReasonUnchanged, "", SkipReasonRepeated}
	for index, item := range planned {
		if item.SkipReason != wantReasons[index] {
			t.Fatalf("unit %d: skip reason %q, want %q", index, item.SkipReason, wantReasons[index])
		}
	}
	issues := SourceExistsIssues(planned)
	if len(issues) != 1 {
		t.Fatalf("issues = %d, want 1: %+v", len(issues), issues)
	}
	issue := issues[0]
	if issue.Code != IMPORT_ISSUE_CODE_SOURCE_EXISTS || issue.Severity != "warning" || issue.UnitIndex == nil || *issue.UnitIndex != 1 || issue.Tuid == nil || *issue.Tuid != "tu-1" {
		t.Fatalf("unexpected issue %+v", issue)
	}
}

func TestPlanImportActionsOverwriteReportsNoSkippedTranslation(t *testing.T) {
	changed := candidateImportPlan(Candidate{SourceText: "Save", TargetText: "Sauvegarder"})
	existingBySource := map[string]ExistingEntry{
		SourceLookupKey("en-US", "fr-FR", "Save"): {ID: "save", TargetText: "Enregistrer"},
	}

	planned := PlanImportActionsWithMode([]Candidate{changed}, map[string]ExistingEntry{}, existingBySource, IMPORT_CONFLICT_MODE_OVERWRITE)

	if planned[0].Action != ImportActionUpdate || len(SourceExistsIssues(planned)) != 0 {
		t.Fatalf("overwrite should update without warnings: %+v", planned[0])
	}
}

func TestSourceExistsIssuesCapsWithSummary(t *testing.T) {
	planned := make([]PlannedImport, MAX_SOURCE_EXISTS_ISSUES+3)
	for index := range planned {
		planned[index] = PlannedImport{Action: ImportActionSkip, SkipReason: IMPORT_SKIP_REASON_SOURCE_EXISTS, Candidate: Candidate{UnitIndex: index}}
	}

	issues := SourceExistsIssues(planned)

	if len(issues) != MAX_SOURCE_EXISTS_ISSUES+1 {
		t.Fatalf("issues = %d, want %d", len(issues), MAX_SOURCE_EXISTS_ISSUES+1)
	}
	summary := issues[len(issues)-1]
	if summary.UnitIndex != nil || summary.Message[:2] != "3 " {
		t.Fatalf("unexpected summary %+v", summary)
	}
}
