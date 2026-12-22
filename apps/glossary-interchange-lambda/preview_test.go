package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/glossaryimport"
	"github.com/stretchr/testify/require"
)

const wideOptions = `{"columnMapping":{"en":{"kind":"locale","value":"en-US"},"fr":{"kind":"locale","value":"fr-FR"},"Notes":{"kind":"field","value":"note"},"Extra":{"kind":"ignore"}}`

func wideImport(extra string) string { return wideOptions + extra + "}" }

func (f glossaryFixture) preview(t *testing.T, runID string) importPreview {
	t.Helper()
	var raw []byte
	require.NoError(t, f.pool.QueryRow(t.Context(), `select preview from glossary_import_runs where id=$1`, runID).Scan(&raw))
	var preview importPreview
	require.NoError(t, json.Unmarshal(raw, &preview))
	return preview
}

// contents is everything an import may write for the glossary, timestamps included.
func (f glossaryFixture) contents(t *testing.T) string {
	t.Helper()
	var contents string
	require.NoError(t, f.pool.QueryRow(t.Context(), `select jsonb_build_object(
		'glossary', (select to_jsonb(g) from glossaries g where id=$1),
		'concepts', (select jsonb_agg(to_jsonb(c) order by id) from glossary_concepts c where glossary_id=$1),
		'terms', (select jsonb_agg(to_jsonb(t) order by id) from glossary_terms t where glossary_id=$1),
		'history', (select jsonb_agg(to_jsonb(h) order by id) from glossary_history_events h where glossary_id=$1),
		'activity', (select jsonb_agg(to_jsonb(a) order by id) from organization_activity_events a where organization_id=$2))::text`,
		f.glossaryID, f.organizationID).Scan(&contents))
	return contents
}

func (f glossaryFixture) completeImport(t *testing.T, format, mode, body, options string) string {
	t.Helper()
	runID := f.importRun(t, format, mode, []byte(body), options)
	require.NoError(t, f.process(t, runID, "import"))
	require.Equal(t, "completed", f.state(t, runID).Status)
	return runID
}

func text(value string) *string { return &value }

func TestDecodeWide(t *testing.T) {
	mapping := map[string]glossaryimport.Target{
		"ID": {Kind: "field", Value: "conceptId"}, "en": {Kind: "locale", Value: "en-US"}, "de_DE": {Kind: "locale", Value: "de-DE"},
		"POS": {Kind: "field", Value: "partOfSpeech"}, "Status": {Kind: "field", Value: "status"}, "x": {Kind: "ignore"},
	}
	body := "\xef\xbb\xbfID,en,de_DE,POS,Status,x\n" +
		"1,cart,Warenkorb,Noun,Preferred,skip\n" +
		"1,basket\n" +
		",'__HYPERLOCALISE_CSV_FORMULA__,,gerund,Great,\n" +
		",,,Verb,,only fields\n"
	concepts, diagnostics, err := decodeWide("csv", []byte(body), mapping, "en-US")
	require.NoError(t, err)
	require.Len(t, concepts, 2)
	require.Equal(t, 2, concepts[0].SourceRow)
	require.True(t, concepts[0].TermsOnly)
	require.False(t, concepts[0].Present.any())
	require.Equal(t, []interchangeTerm{
		{Locale: "en-US", Term: "cart", PartOfSpeech: "noun", Status: "preferred"},
		{Locale: "de-DE", Term: "Warenkorb", PartOfSpeech: "noun", Status: "preferred"},
		{Locale: "en-US", Term: "basket"},
	}, concepts[0].Terms)
	codes := []string{}
	for _, diagnostic := range diagnostics {
		codes = append(codes, fmt.Sprintf("%d %s %s", diagnostic.SourceRow, diagnostic.Severity, diagnostic.Code))
	}
	require.Equal(t, []string{"4 warning invalid_partOfSpeech", "4 warning invalid_status", "5 error row_has_no_terms"}, codes)

	_, _, err = decodeWide("csv", []byte("en,fr\ncart,panier\n"), mapping, "en-US")
	require.ErrorContains(t, err, "a mapped column is not in the file")
	_, _, err = decodeWide("tbx", []byte("<tbx/>"), mapping, "en-US")
	require.Error(t, err)
}

func TestDecodeWideNamesConceptsByTheirSourceTerm(t *testing.T) {
	mapping := map[string]glossaryimport.Target{
		"ID": {Kind: "field", Value: "conceptId"}, "fr": {Kind: "locale", Value: "fr-FR"}, "en": {Kind: "locale", Value: "en-US"},
	}
	concepts, _, err := decodeWide("csv", []byte("ID,fr,en\n,Panier,Cart\n7,Colis,\n7,,Parcel\n,Facture,\n"), mapping, "en_US")
	require.NoError(t, err)
	names := []string{}
	for _, concept := range concepts {
		names = append(names, concept.PrimaryTerm)
	}
	require.Equal(t, []string{"Cart", "Parcel", "Facture"}, names)
}

func TestPreviewCountsChangesAndWritesNothing(t *testing.T) {
	f := newGlossaryFixture(t)
	f.seed(t)
	f.exec(t, `update glossary_terms set status='preferred', note='Keep', review_status='approved', case_sensitive=true where glossary_id=$1`, f.glossaryID)
	before := f.contents(t)
	body := "en,fr,Notes,Extra\n" +
		"checkout,Paiement,,\n" + // only the source term's case changes
		"Cart,,,\n" +
		"Wishlist,Envies,Saved items,x\n" +
		",Panier,,\n" +
		",,Lonely note,\n"
	runID := f.importRun(t, "csv", "preview", []byte(body), wideImport(`,"previewForMode":"merge"`))
	require.NoError(t, f.process(t, runID, "import"))
	require.Equal(t, before, f.contents(t))

	state := f.state(t, runID)
	require.Equal(t, "completed", state.Status)
	require.Equal(t, map[string]int{"concepts": 3, "terms": 5, "new": 1, "updated": 1, "unchanged": 1, "skipped": 2}, state.Counts)
	preview := f.preview(t, runID)
	require.False(t, preview.Truncated)
	require.Len(t, preview.Rows, 2)
	checkout := f.terms(t)[1]
	require.Equal(t, previewRow{ConceptID: &checkout.ConceptID, PrimaryTerm: "Checkout", Kind: conceptUpdated, Changes: []previewChange{
		{Locale: text("en-US"), Field: "term", Before: text("Checkout"), After: text("checkout")},
	}}, preview.Rows[0])
	require.Equal(t, previewRow{PrimaryTerm: "Wishlist", Kind: conceptNew, Changes: []previewChange{
		{Field: "note", After: text("Saved items")},
		{Locale: text("en-US"), Field: "term", After: text("Wishlist")},
		{Locale: text("fr-FR"), Field: "term", After: text("Envies")},
	}}, preview.Rows[1])
	require.Len(t, preview.Skipped, 2)
	require.Equal(t, "row_has_no_terms", preview.Skipped[0].Code)
	require.Equal(t, 6, *preview.Skipped[0].SourceRow)
	require.Equal(t, "missing_source_locale", preview.Skipped[1].Code)
	require.Equal(t, "Panier", preview.Skipped[1].Term)
	require.Equal(t, 5, *preview.Skipped[1].SourceRow)

	// The import the preview stands for does what it said.
	f.completeImport(t, "csv", "merge", body, wideImport(""))
	require.Equal(t, 3, f.conceptCount(t))
	again := f.completeImport(t, "csv", "preview", body, wideImport(""))
	require.Equal(t, 3, f.state(t, again).Counts["unchanged"])
	require.Empty(t, f.preview(t, again).Rows)
}

func TestPreviewFollowsTheChosenMode(t *testing.T) {
	f := newGlossaryFixture(t)
	f.seed(t)
	body := "conceptId,locale,term,description\nx,en-US,Checkout,Pay now\ny,en-US,Wishlist,\n"
	counts := func(mode string) map[string]int {
		runID := f.completeImport(t, "csv", "preview", body, `{"previewForMode":"`+mode+`"}`)
		return f.state(t, runID).Counts
	}
	require.Equal(t, map[string]int{"concepts": 2, "terms": 2, "new": 1, "updated": 1, "unchanged": 0, "skipped": 0}, counts("merge"))
	require.Equal(t, map[string]int{"concepts": 2, "terms": 2, "new": 1, "updated": 0, "unchanged": 0, "skipped": 1}, counts("create"))
	require.Equal(t, map[string]int{"concepts": 2, "terms": 2, "new": 0, "updated": 1, "unchanged": 0, "skipped": 1}, counts("update"))
	require.Equal(t, map[string]int{"concepts": 2, "terms": 2, "new": 1, "updated": 1, "unchanged": 0, "skipped": 0, "removed": 1}, counts("replace"))
	require.Equal(t, 2, f.conceptCount(t))

	created := f.completeImport(t, "csv", "preview", body, `{"previewForMode":"create"}`)
	require.Equal(t, "concept_exists", f.preview(t, created).Skipped[0].Code)
	replaced := f.preview(t, f.completeImport(t, "csv", "preview", body, `{"previewForMode":"replace"}`))
	require.Equal(t, conceptRemoved, replaced.Rows[2].Kind)
	require.Equal(t, "Cart", replaced.Rows[2].PrimaryTerm)
	require.False(t, replaced.ReplaceBlocked)
	blocked := f.preview(t, f.completeImport(t, "csv", "preview", body+"z,fr-FR,Seul,\n", `{"previewForMode":"replace"}`))
	require.True(t, blocked.ReplaceBlocked)
}

func TestPreviewStoresAtMostTheFirstRows(t *testing.T) {
	f := newGlossaryFixture(t)
	var body strings.Builder
	body.WriteString("en,fr,Notes,Extra\n")
	for i := range maxPreviewRows + 5 {
		fmt.Fprintf(&body, "term %d,,,\n", i)
	}
	runID := f.completeImport(t, "csv", "preview", body.String(), wideImport(""))
	require.Equal(t, maxPreviewRows+5, f.state(t, runID).Counts["new"])
	preview := f.preview(t, runID)
	require.Len(t, preview.Rows, maxPreviewRows)
	require.True(t, preview.Truncated)
}

func TestWideImportLeavesMatchingTermsAlone(t *testing.T) {
	f := newGlossaryFixture(t)
	f.seed(t)
	f.exec(t, `update glossary_terms set status='preferred', note='Keep', gender='masculine', forbidden=true, case_sensitive=true, review_status='approved' where glossary_id=$1`, f.glossaryID)
	const termsSQL = `select jsonb_agg(to_jsonb(t) order by id)::text from glossary_terms t where glossary_id=$1`
	var before, after string
	require.NoError(t, f.pool.QueryRow(t.Context(), termsSQL, f.glossaryID).Scan(&before))
	conceptID := f.terms(t)[1].ConceptID
	body := "Concept,en,fr,Notes,Extra\n" + conceptID + ",Checkout,Paiement,New note,\n,Cart,,,\n"
	options := strings.Replace(wideImport(""), `"en":`, `"Concept":{"kind":"field","value":"conceptId"},"en":`, 1)
	f.completeImport(t, "csv", "merge", body, options)
	require.NoError(t, f.pool.QueryRow(t.Context(), termsSQL, f.glossaryID).Scan(&after))
	require.Equal(t, before, after)
	require.Equal(t, 2, f.conceptCount(t))
	var note string
	require.NoError(t, f.pool.QueryRow(t.Context(), `select note from glossary_concepts where id=$1`, conceptID).Scan(&note))
	require.Equal(t, "New note", note)
}

type storedTerm struct {
	Status, ReviewStatus              string
	ProposalSource, Reason, Author    *string
	CaseSensitive, WordForms, Archive bool
}

func (f glossaryFixture) stored(t *testing.T, locale, term string) storedTerm {
	t.Helper()
	var row storedTerm
	require.NoError(t, f.pool.QueryRow(t.Context(), `select status, review_status, proposal_source, review_reason, created_by_user_id::text, case_sensitive, include_word_forms, archived_at is not null from glossary_terms where glossary_id=$1 and locale=$2 and term=$3`, f.glossaryID, locale, term).
		Scan(&row.Status, &row.ReviewStatus, &row.ProposalSource, &row.Reason, &row.Author, &row.CaseSensitive, &row.WordForms, &row.Archive))
	return row
}

func TestImportKeepsReviewStatusAndRevivesArchivedTerms(t *testing.T) {
	f := newGlossaryFixture(t)
	f.seed(t)
	f.exec(t, `update glossary_terms set review_status='approved' where glossary_id=$1`, f.glossaryID)
	f.completeImport(t, "csv", "merge", seedCSV, `{}`)
	require.Equal(t, "approved", f.stored(t, "en-US", "Checkout").ReviewStatus, "a blank review status says nothing")
	f.completeImport(t, "csv", "merge", "conceptId,locale,term,primaryTerm,reviewStatus\nc,en-US,Checkout,Checkout,rejected\n", `{}`)
	require.Equal(t, "rejected", f.stored(t, "en-US", "Checkout").ReviewStatus, "a given one still wins")

	f.exec(t, `update glossary_terms set archived_at=now(), review_status='rejected', review_reason='No', proposal_source='qa_check' where glossary_id=$1 and term='Paiement'`, f.glossaryID)
	f.completeImport(t, "csv", "merge", seedCSV, `{}`)
	require.Equal(t, storedTerm{Status: "draft", ReviewStatus: "approved", WordForms: true}, f.stored(t, "fr-FR", "Paiement"))

	// A case variant of a live term must not collide with an archived one.
	f.exec(t, `insert into glossary_terms (glossary_id, concept_id, locale, term, source_term, target_term, archived_at) select glossary_id, concept_id, locale, 'cart', 'cart', 'cart', now() from glossary_terms where glossary_id=$1 and term='Cart'`, f.glossaryID)
	f.completeImport(t, "csv", "merge", "en,fr,Notes,Extra\ncart,,,\n", wideImport(""))
	require.False(t, f.stored(t, "en-US", "cart").Archive)
	require.Len(t, f.terms(t), 3)
}

func TestImportTakesTheGlossarysMatchingDefaults(t *testing.T) {
	f := newGlossaryFixture(t)
	f.exec(t, `update glossaries set default_include_word_forms=false, default_case_sensitive=true where id=$1`, f.glossaryID)
	f.completeImport(t, "csv", "merge", "conceptId,locale,term,caseSensitive\na,en-US,Alpha,\nb,en-US,Beta,false\n", `{}`)
	alpha, beta := f.stored(t, "en-US", "Alpha"), f.stored(t, "en-US", "Beta")
	require.True(t, alpha.CaseSensitive)
	require.False(t, alpha.WordForms)
	require.False(t, beta.CaseSensitive)
	again := f.completeImport(t, "csv", "preview", "conceptId,locale,term\na,en-US,Alpha\n", `{}`)
	require.Equal(t, 1, f.state(t, again).Counts["unchanged"])
}

func TestManagerImportApprovesNewTerms(t *testing.T) {
	const file = `<tbx><text><body><conceptEntry id="1">
		<langSec xml:lang="en-US"><termSec><term>Basket</term><termNote type="administrativeStatus">preferredTerm-admn-sts</termNote></termSec></langSec>
		<langSec xml:lang="fr-FR"><termSec><term>Corbeille</term><termNote type="status">New</termNote></termSec></langSec>
		<langSec xml:lang="de-DE"><termSec><term>Korb</term><descrip type="reviewStatus">rejected</descrip></termSec></langSec>
	</conceptEntry></body></text></tbx>`
	f := newGlossaryFixture(t)
	f.completeImport(t, "tbx", "merge", file, `{}`)
	require.Equal(t, "approved", f.stored(t, "en-US", "Basket").ReviewStatus, "the file says nothing about review")
	require.Equal(t, "proposed", f.stored(t, "fr-FR", "Corbeille").ReviewStatus, "the other tool calls the term new")
	require.Equal(t, "rejected", f.stored(t, "de-DE", "Korb").ReviewStatus, "the file's review status wins")

	f.exec(t, `update glossary_terms set review_status='approved' where glossary_id=$1`, f.glossaryID)
	f.completeImport(t, "tbx", "merge", file, `{}`)
	require.Equal(t, "approved", f.stored(t, "fr-FR", "Corbeille").ReviewStatus, "a term approved since stays approved")

	f.completeImport(t, "tbx", "merge", strings.ReplaceAll(file, "Basket", "Hamper"), `{"contributor":true}`)
	require.Equal(t, "proposed", f.stored(t, "en-US", "Hamper").ReviewStatus)
}

func TestContributorImportAddsProposals(t *testing.T) {
	f := newGlossaryFixture(t)
	f.seed(t)
	f.exec(t, `update glossary_terms set review_status='approved' where glossary_id=$1 and term='Cart'`, f.glossaryID)
	f.completeImport(t, "csv", "merge", "conceptId,locale,term,reviewStatus\na,en-US,Cart,rejected\nb,en-US,Wishlist,approved\n", `{"contributor":true}`)
	require.Equal(t, "approved", f.stored(t, "en-US", "Cart").ReviewStatus)
	wishlist := f.stored(t, "en-US", "Wishlist")
	require.Equal(t, "proposed", wishlist.ReviewStatus, "a file cannot approve terms for a contributor")
	require.Equal(t, "contributor", *wishlist.ProposalSource)
	var conceptStatus string
	require.NoError(t, f.pool.QueryRow(t.Context(), `select review_status from glossary_concepts where glossary_id=$1 and primary_term='Wishlist'`, f.glossaryID).Scan(&conceptStatus))
	require.Equal(t, "proposed", conceptStatus)
	require.Equal(t, f.userID, *wishlist.Author)
}

func TestImportRecordsWhoChangedTheGlossary(t *testing.T) {
	f := newGlossaryFixture(t)
	f.seed(t)
	f.exec(t, `delete from glossary_history_events where glossary_id=$1`, f.glossaryID)
	runID := f.importRun(t, "csv", "merge", []byte("en,fr,Notes,Extra\nCart,Panier,,\nCheckout,Paiement,,\nWishlist,,,\n,,lonely,\n"), wideImport(""))
	f.exec(t, `update glossary_import_runs set source_filename='terms.csv' where id=$1`, runID)
	require.NoError(t, f.process(t, runID, "import"))
	require.NoError(t, f.process(t, runID, "import"), "a second delivery is a no-op")

	var updatedBy string
	require.NoError(t, f.pool.QueryRow(t.Context(), `select updated_by_user_id::text from glossaries where id=$1`, f.glossaryID).Scan(&updatedBy))
	require.Equal(t, f.userID, updatedBy)
	var events int
	var actorKind, actor, attributes string
	require.NoError(t, f.pool.QueryRow(t.Context(), `select count(*) over (), actor_kind, actor_user_id::text, attributes::text from glossary_history_events where glossary_id=$1 and event_type='imported' and concept_id is null and term_id is null and version=1`, f.glossaryID).
		Scan(&events, &actorKind, &actor, &attributes))
	require.Equal(t, 1, events)
	require.Equal(t, "user", actorKind)
	require.Equal(t, f.userID, actor)
	require.JSONEq(t, `{"resourceKind":"glossary","runId":"`+runID+`","created":1,"updated":1,"skipped":1,"filename":"terms.csv"}`, attributes)
}
