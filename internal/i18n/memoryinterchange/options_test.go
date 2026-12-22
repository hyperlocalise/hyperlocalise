package memoryinterchange

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestParseImportOptionsDefaultsAndValidation(t *testing.T) {
	options, err := ParseImportOptions("", "")
	if err != nil || options != DefaultImportOptions() {
		t.Fatalf("ParseImportOptions(empty) = %+v, %v", options, err)
	}
	if options.ReviewStatus != REVIEW_STATUS_PENDING || options.ConflictMode != IMPORT_CONFLICT_MODE_ADD {
		t.Fatalf("defaults = %+v, want pending/add", options)
	}
	options, err = ParseImportOptions(" Approved ", "OVERWRITE")
	if err != nil || options.ReviewStatus != REVIEW_STATUS_APPROVED || !options.Overwrite() {
		t.Fatalf("ParseImportOptions(approved, overwrite) = %+v, %v", options, err)
	}
	options, err = ParseImportOptions("needs_review", "add")
	if err != nil || options.ReviewStatus != REVIEW_STATUS_PENDING || options.Overwrite() {
		t.Fatalf("ParseImportOptions(needs_review, add) = %+v, %v", options, err)
	}
	for _, raw := range [][2]string{{"rejected", ""}, {"draft", ""}, {"", "merge"}, {"", "replace"}} {
		if _, err := ParseImportOptions(raw[0], raw[1]); err == nil {
			t.Fatalf("ParseImportOptions(%q, %q) succeeded, want error", raw[0], raw[1])
		}
	}
}

func TestImportOptionsStatusForOnlyTightens(t *testing.T) {
	tests := []struct {
		option, unit, want string
	}{
		{REVIEW_STATUS_PENDING, "", REVIEW_STATUS_PENDING},
		{REVIEW_STATUS_APPROVED, "", REVIEW_STATUS_APPROVED},
		{REVIEW_STATUS_PENDING, REVIEW_STATUS_APPROVED, REVIEW_STATUS_PENDING},
		{REVIEW_STATUS_APPROVED, REVIEW_STATUS_PENDING, REVIEW_STATUS_PENDING},
		{REVIEW_STATUS_APPROVED, REVIEW_STATUS_REJECTED, REVIEW_STATUS_REJECTED},
		{REVIEW_STATUS_PENDING, REVIEW_STATUS_REJECTED, REVIEW_STATUS_REJECTED},
		{"", "", REVIEW_STATUS_PENDING},
	}
	for _, tt := range tests {
		got := ImportOptions{ReviewStatus: tt.option}.StatusFor(Candidate{ReviewStatus: tt.unit})
		if got != tt.want {
			t.Errorf("StatusFor(option=%q, unit=%q) = %q, want %q", tt.option, tt.unit, got, tt.want)
		}
	}
}

func TestParseExportReviewStatus(t *testing.T) {
	tests := map[string]string{"": REVIEW_STATUS_APPROVED, "all": "", "ALL": "", "pending": REVIEW_STATUS_PENDING, "rejected": REVIEW_STATUS_REJECTED, "approved": REVIEW_STATUS_APPROVED}
	for raw, want := range tests {
		got, err := ParseExportReviewStatus(raw)
		if err != nil || got != want {
			t.Errorf("ParseExportReviewStatus(%q) = %q, %v; want %q", raw, got, err, want)
		}
	}
	if _, err := ParseExportReviewStatus("draft"); err == nil {
		t.Fatal("ParseExportReviewStatus(draft) succeeded, want error")
	}
}

func TestExportQueryFiltersReviewStatus(t *testing.T) {
	query, args := ExportQuery("m1", ExportFilter{SourceLocale: "en", TargetLocale: "fr", ReviewStatus: REVIEW_STATUS_APPROVED})
	if !strings.Contains(query, "e.review_status=$4") || !strings.Contains(query, "e.source_locale=$2") || !strings.Contains(query, "e.target_locale=$3") {
		t.Fatalf("query = %s", query)
	}
	if !reflect.DeepEqual(args, []any{"m1", "en", "fr", REVIEW_STATUS_APPROVED}) {
		t.Fatalf("args = %v", args)
	}
	query, args = ExportQuery("m1", ExportFilter{})
	if strings.Contains(query, "review_status=$") || len(args) != 1 {
		t.Fatalf("unfiltered query = %s args = %v", query, args)
	}
}

type fakeExportRow []any

func (row fakeExportRow) Scan(dest ...any) error {
	for i, value := range row {
		reflect.ValueOf(dest[i]).Elem().Set(reflect.ValueOf(value))
	}
	return nil
}

func TestScanExportRowPrefersImportedMetadata(t *testing.T) {
	created := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	updated := time.Date(2026, 2, 3, 4, 5, 6, 0, time.UTC)
	key := "tmx:a:fr"
	row := func(metadata string) fakeExportRow {
		return fakeExportRow{"en", "fr", "Hi", "Salut", 100, &key, REVIEW_STATUS_PENDING, []byte(metadata), created, updated, "Ann Lee", "Bo Chan"}
	}

	plain, err := ScanExportRow(row(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	if !plain.CreatedAt.Equal(created) || !plain.ChangedAt.Equal(updated) || plain.CreatedBy != "Ann Lee" || plain.ChangedBy != "Bo Chan" || plain.Context != "" || plain.ReviewStatus != REVIEW_STATUS_PENDING {
		t.Fatalf("plain = %+v", plain)
	}

	imported, err := ScanExportRow(row(`{"context":"cta","externalCreatedAt":"2020-05-06T07:08:09Z","externalUpdatedAt":"2021-05-06T07:08:09Z","externalCreatedBy":"alice","externalUpdatedBy":"bob"}`))
	if err != nil {
		t.Fatal(err)
	}
	if imported.Context != "cta" || imported.CreatedBy != "alice" || imported.ChangedBy != "bob" ||
		imported.CreatedAt.Format(time.RFC3339) != "2020-05-06T07:08:09Z" || imported.ChangedAt.Format(time.RFC3339) != "2021-05-06T07:08:09Z" {
		t.Fatalf("imported = %+v", imported)
	}
}

func TestImportMetadataJSON(t *testing.T) {
	if got := string(ImportMetadataJSON(Candidate{})); got != "{}" {
		t.Fatalf("empty metadata = %s", got)
	}
	created := time.Date(2024, 1, 2, 3, 4, 5, 0, time.UTC)
	var got map[string]string
	if err := json.Unmarshal(ImportMetadataJSON(Candidate{Context: " cta ", CreatedAt: &created, CreatedBy: "alice"}), &got); err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"context": "cta", "externalCreatedAt": "2024-01-02T03:04:05Z", "externalCreatedBy": "alice"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("metadata = %v, want %v", got, want)
	}
}

func TestParseTMXKeepsUnitMetadataAndPerUnitSourceLanguage(t *testing.T) {
	content := `<?xml version="1.0"?><tmx version="1.4"><header srclang="*all*"/><body>` +
		`<tu tuid="one" srclang="fr-FR" creationdate="20240102T030405Z" creationid="alice" changedate="20240203T040506Z" changeid="bob">` +
		`<prop type="x-context">checkout.cta</prop><prop type="x-review-status">rejected</prop>` +
		`<tuv xml:lang="en-US"><seg>Pay</seg></tuv><tuv xml:lang="fr-FR"><seg>Payer</seg></tuv></tu>` +
		`<tu tuid="two" srclang="en-US"><prop type="context">home</prop><tuv xml:lang="fr-FR"><seg>Accueil</seg></tuv><tuv xml:lang="en-US"><seg>Home</seg></tuv></tu>` +
		`</body></tmx>`
	candidates, issues, header := ParseTMX(content)
	if len(issues) != 0 || len(candidates) != 2 {
		t.Fatalf("ParseTMX() = %d candidates, issues %v", len(candidates), issues)
	}
	if header != nil {
		t.Fatalf("header = %q, want nil for *all*", *header)
	}
	first := candidates[0]
	if first.SourceLocale != "fr-FR" || first.SourceText != "Payer" || first.TargetLocale != "en-US" || first.TargetText != "Pay" {
		t.Fatalf("first source/target = %+v", first)
	}
	if first.Context != "checkout.cta" || first.ReviewStatus != REVIEW_STATUS_REJECTED || first.CreatedBy != "alice" || first.ChangedBy != "bob" {
		t.Fatalf("first metadata = %+v", first)
	}
	if first.CreatedAt == nil || first.CreatedAt.Format(time.RFC3339) != "2024-01-02T03:04:05Z" || first.ChangedAt == nil || first.ChangedAt.Format(time.RFC3339) != "2024-02-03T04:05:06Z" {
		t.Fatalf("first dates = %v %v", first.CreatedAt, first.ChangedAt)
	}
	second := candidates[1]
	if second.SourceLocale != "en-US" || second.SourceText != "Home" || second.Context != "home" || second.ReviewStatus != "" || second.CreatedAt != nil {
		t.Fatalf("second = %+v", second)
	}
}

func TestSerializeTMXRoundTripsMetadata(t *testing.T) {
	created := time.Date(2024, 1, 2, 3, 4, 5, 0, time.UTC)
	changed := time.Date(2024, 2, 3, 4, 5, 6, 0, time.UTC)
	rows := []Candidate{
		{SourceLocale: "en", TargetLocale: "fr", SourceText: "Pay", TargetText: "Payer", MatchScore: 100, ReviewStatus: REVIEW_STATUS_APPROVED, Context: "cta", CreatedAt: &created, ChangedAt: &changed, CreatedBy: "alice", ChangedBy: "bob"},
		{SourceLocale: "de", TargetLocale: "fr", SourceText: "Haus", TargetText: "Maison", MatchScore: 100, ReviewStatus: REVIEW_STATUS_PENDING},
	}
	body := string(SerializeTMX(rows))
	for _, want := range []string{
		`srclang="*all*"`,
		`<tu srclang="en" creationdate="20240102T030405Z" creationid="alice" changedate="20240203T040506Z" changeid="bob">`,
		`<prop type="x-context">cta</prop>`,
		`<tu srclang="de">`,
		`<prop type="x-review-status">pending</prop>`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("TMX missing %q:\n%s", want, body)
		}
	}
	if strings.Contains(body, `<prop type="x-review-status">approved</prop>`) {
		t.Fatalf("approved status should be implied:\n%s", body)
	}
	// A made-up tuid would match unrelated entries when the file is imported.
	if strings.Contains(body, "tuid=") {
		t.Fatalf("entries without a key should have no tuid:\n%s", body)
	}
	parsed, issues, _ := ParseTMX(body)
	if len(issues) != 0 || len(parsed) != 2 {
		t.Fatalf("ParseTMX(round trip) = %d, %v", len(parsed), issues)
	}
	if parsed[0].Context != "cta" || parsed[0].CreatedBy != "alice" || !parsed[0].ChangedAt.Equal(changed) {
		t.Fatalf("round trip first = %+v", parsed[0])
	}
	if parsed[1].SourceLocale != "de" || parsed[1].SourceText != "Haus" || parsed[1].ReviewStatus != REVIEW_STATUS_PENDING {
		t.Fatalf("round trip second = %+v", parsed[1])
	}
}

func TestPlanImportActionsWithModeOverwrite(t *testing.T) {
	existingKey := "tmx:other:fr-FR"
	existingBySource := map[string]ExistingEntry{
		SourceLookupKey("en-US", "fr-FR", "Hello"): {ID: "entry-1"},
		SourceLookupKey("en-US", "fr-FR", "Cart"):  {ID: "entry-2", ExternalKey: &existingKey},
	}
	candidates := []Candidate{
		{SourceLocale: "en-US", TargetLocale: "fr-FR", SourceText: "Hello", TargetText: "Salut"},
		{SourceLocale: "en-US", TargetLocale: "fr-FR", SourceText: "Hello", TargetText: "Coucou"},
		{SourceLocale: "en-US", TargetLocale: "fr-FR", SourceText: "Cart", TargetText: "Panier", ExternalKey: strPtr("tmx:mine:fr-FR")},
		{SourceLocale: "en-US", TargetLocale: "fr-FR", SourceText: "New", TargetText: "Nouveau"},
	}

	add := PlanImportActionsWithMode(candidates, map[string]ExistingEntry{}, existingBySource, IMPORT_CONFLICT_MODE_ADD)
	if got := planActions(add); !reflect.DeepEqual(got, []ImportAction{ImportActionSkip, ImportActionSkip, ImportActionSkip, ImportActionCreate}) {
		t.Fatalf("add plan = %v", got)
	}
	if !reflect.DeepEqual(PlanImportActions(candidates, map[string]ExistingEntry{}, existingBySource), add) {
		t.Fatal("PlanImportActions should plan add mode")
	}

	overwrite := PlanImportActionsWithMode(candidates, map[string]ExistingEntry{}, existingBySource, IMPORT_CONFLICT_MODE_OVERWRITE)
	// The repeated "Hello" is imported once; the first unit wins.
	if got := planActions(overwrite); !reflect.DeepEqual(got, []ImportAction{ImportActionUpdate, ImportActionSkip, ImportActionUpdate, ImportActionCreate}) {
		t.Fatalf("overwrite plan = %v", got)
	}
	if overwrite[0].ExistingID != "entry-1" || overwrite[2].ExistingID != "entry-2" {
		t.Fatalf("overwrite targets = %q %q", overwrite[0].ExistingID, overwrite[2].ExistingID)
	}
	if overwrite[2].Candidate.ExternalKey != nil {
		t.Fatalf("overwrite must keep the entry's own external key, got %q", *overwrite[2].Candidate.ExternalKey)
	}
	if candidates[2].ExternalKey == nil {
		t.Fatal("planning must not change the caller's candidates")
	}
}

func planActions(planned []PlannedImport) []ImportAction {
	actions := make([]ImportAction, 0, len(planned))
	for _, item := range planned {
		actions = append(actions, item.Action)
	}
	return actions
}
