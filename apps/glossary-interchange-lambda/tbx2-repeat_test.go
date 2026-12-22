package main

import (
	"fmt"
	"sort"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

const tbx2Contributor = `{"contributor":true}`

// tbx2Term is a term as TBX 2 terminology tools export it: a status and a forbidden flag of its own.
func tbx2Term(locale, term, status, extra string) string {
	return fmt.Sprintf(`<langSet xml:lang="%s"><tig><term>%s</term><termNote type="status">%s</termNote>%s</tig></langSet>`,
		locale, term, status, extra)
}

func tbx2File(entries ...string) string {
	var body strings.Builder
	for i, entry := range entries {
		fmt.Fprintf(&body, `<termEntry id="%d">%s</termEntry>`, 7001+i, entry)
	}
	return `<?xml version="1.0" encoding="UTF-8"?><martif type="TBX-Basic" xml:lang="en"><text><body>` + body.String() + `</body></text></martif>`
}

const (
	tbx2Preferred = `<termNote type="preferred">true</termNote><termNote type="forbidden">false</termNote>`
	tbx2Forbidden = `<termNote type="forbidden">true</termNote>`
)

func tbx2CartFile(french string) string {
	return tbx2File(
		tbx2Term("en-US", "cart", "Approved", tbx2Preferred)+
			tbx2Term("fr-FR", french, "Approved", tbx2Preferred)+
			tbx2Term("fr-FR", "chariot", "Approved", tbx2Forbidden)+
			tbx2Term("de", "Warenkorb", "Approved", ""),
		tbx2Term("en-US", "voucher", "Approved", "")+tbx2Term("fr-FR", "coupon", "New", ""),
	)
}

// termStates lists each live term with its concept's row number, status, forbidden flag and review
// status, so two equal lists also mean the same terms sit together.
func (f glossaryFixture) termStates(t *testing.T) []string {
	t.Helper()
	rows, err := f.pool.Query(t.Context(), `select t.concept_id::text, format('%s: %s | %s%s | %s', t.locale, t.term, t.status, case when t.forbidden then ', forbidden' else '' end, t.review_status)
		from glossary_terms t join glossary_concepts c on c.id = t.concept_id where t.glossary_id=$1 and t.archived_at is null and c.archived_at is null order by t.locale, t.term`, f.glossaryID)
	require.NoError(t, err)
	defer rows.Close()
	concepts := map[string][]string{}
	for rows.Next() {
		var concept, term string
		require.NoError(t, rows.Scan(&concept, &term))
		concepts[concept] = append(concepts[concept], term)
	}
	require.NoError(t, rows.Err())
	out := []string{}
	for _, terms := range concepts {
		out = append(out, strings.Join(terms, "\n"))
	}
	sort.Strings(out)
	return out
}

func newTBX2Fixture(t *testing.T) glossaryFixture {
	t.Helper()
	f := newGlossaryFixture(t)
	f.exec(t, `update glossaries set locale_coverage='["fr-FR","de-DE"]'::jsonb where id=$1`, f.glossaryID)
	return f
}

func TestImportTBX2TwiceKeepsConceptsAndStatuses(t *testing.T) {
	f := newTBX2Fixture(t)
	want := []string{
		"de-DE: Warenkorb | admitted | approved\nen-US: cart | preferred | approved\nfr-FR: chariot | admitted, forbidden | approved\nfr-FR: panier | preferred | approved",
		"en-US: voucher | admitted | approved\nfr-FR: coupon | draft | proposed",
	}
	f.completeImport(t, "tbx", "merge", tbx2CartFile("panier"), `{}`)
	require.Equal(t, want, f.termStates(t))
	first := f.terms(t)
	preview := f.completeImport(t, "tbx", "preview", tbx2CartFile("panier"), `{"previewForMode":"merge"}`)
	require.Equal(t, map[string]int{"concepts": 2, "terms": 6, "new": 0, "updated": 0, "unchanged": 2, "skipped": 0}, f.state(t, preview).Counts)
	f.completeImport(t, "tbx", "merge", tbx2CartFile("panier"), `{}`)
	require.Equal(t, want, f.termStates(t))
	require.Equal(t, first, f.terms(t), "the second import adds and moves nothing")

	// A corrected translation joins the concept it corrects.
	f.completeImport(t, "tbx", "merge", tbx2CartFile("panier d'achat"), `{}`)
	require.Equal(t, 2, f.conceptCount(t))
	require.Contains(t, f.termStates(t)[0], "fr-FR: panier d'achat | preferred | approved")
	require.Contains(t, f.termStates(t)[0], "fr-FR: panier | preferred | approved")

	// The export carries all of it into another glossary.
	exportID := f.queueRun(t, "export", "tbx", "create", "", `{}`)
	require.NoError(t, f.process(t, exportID, "export"))
	other := newTBX2Fixture(t)
	other.completeImport(t, "tbx", "merge", string(f.readObject(t, *f.state(t, exportID).ResultKey)), `{}`)
	require.Equal(t, f.termStates(t), other.termStates(t))
}

func TestImportTBX2ByAContributorApprovesNothing(t *testing.T) {
	f := newTBX2Fixture(t)
	want := []string{
		"de-DE: Warenkorb | admitted | proposed\nen-US: cart | preferred | proposed\nfr-FR: chariot | admitted, forbidden | proposed\nfr-FR: panier | preferred | proposed",
		"en-US: voucher | admitted | proposed\nfr-FR: coupon | draft | proposed",
	}
	for range 2 {
		f.completeImport(t, "tbx", "merge", tbx2CartFile("panier"), tbx2Contributor)
		require.Equal(t, want, f.termStates(t))
	}
}
