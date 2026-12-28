package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/glossarypicture"
	"github.com/stretchr/testify/require"
)

func pngBytes(t *testing.T, shade uint8) []byte {
	t.Helper()
	img := image.NewGray(image.Rect(0, 0, 2, 2))
	img.SetGray(0, 0, color.Gray{Y: shade})
	var body bytes.Buffer
	require.NoError(t, png.Encode(&body, img))
	return body.Bytes()
}

func (f glossaryFixture) storePicture(t *testing.T, content []byte) string {
	t.Helper()
	picture, err := glossarypicture.New("pump.png", content)
	require.NoError(t, err)
	id, err := glossarypicture.Store(t.Context(), f.pool, f.objects, glossarypicture.Owner{OrganizationID: f.organizationID, GlossaryID: f.glossaryID, UserID: f.userID}, picture)
	require.NoError(t, err)
	return id
}

func (f glossaryFixture) figures(t *testing.T) map[string]string {
	t.Helper()
	concepts, err := loadConcepts(t.Context(), f.pool, f.glossaryID)
	require.NoError(t, err)
	figures := map[string]string{}
	for _, concept := range concepts {
		figures[concept.PrimaryTerm] = concept.Figure
	}
	return figures
}

func (f glossaryFixture) pictureCount(t *testing.T) int {
	t.Helper()
	var count int
	require.NoError(t, f.pool.QueryRow(t.Context(), `select count(*) from stored_files where organization_id=$1`, f.organizationID).Scan(&count))
	return count
}

func (f glossaryFixture) importFile(t *testing.T, format, mode string, body []byte) string {
	t.Helper()
	runID := f.importRun(t, format, mode, body, `{}`)
	require.NoError(t, f.process(t, runID, "import"))
	require.Equal(t, "completed", f.state(t, runID).Status)
	return runID
}

func TestPicturesSurviveATBXRoundTrip(t *testing.T) {
	f := newGlossaryFixture(t)
	f.seed(t)
	pump := pngBytes(t, 10)
	id := f.storePicture(t, pump)
	f.exec(t, `update glossary_concepts set figure=$2 where glossary_id=$1 and primary_term='Checkout'`, f.glossaryID, id)
	f.exec(t, `update glossary_concepts set figure='https://example.com/cart.png' where glossary_id=$1 and primary_term='Cart'`, f.glossaryID)
	want := f.figures(t)

	exportID := f.queueRun(t, "export", "tbx", "create", "", `{}`)
	require.NoError(t, f.process(t, exportID, "export"))
	state := f.state(t, exportID)
	require.NotContains(t, state.Counts, "picturesLeftOut")
	file := f.readObject(t, *state.ResultKey)
	require.Contains(t, string(file), base64.StdEncoding.EncodeToString(pump))

	// The same file changes nothing here, and says so before it is imported.
	previewID := f.importFile(t, "tbx", "preview", file)
	require.Equal(t, 2, f.state(t, previewID).Counts["unchanged"])
	f.importFile(t, "tbx", "merge", file)
	require.Equal(t, want, f.figures(t))
	require.Equal(t, 1, f.pictureCount(t))

	// Another workspace gets a copy of its own, once.
	other := newGlossaryFixture(t)
	previewID = other.importFile(t, "tbx", "preview", file)
	require.Equal(t, 2, other.state(t, previewID).Counts["new"])
	require.Zero(t, other.pictureCount(t), "a preview stores nothing")
	other.importFile(t, "tbx", "merge", file)
	other.importFile(t, "tbx", "replace", file)
	figures := other.figures(t)
	require.Equal(t, "https://example.com/cart.png", figures["Cart"])
	require.NotEqual(t, id, figures["Checkout"])
	require.Equal(t, 1, other.pictureCount(t))
	pictures, leftOut, err := glossarypicture.LoadForExport(t.Context(), other.pool, other.objects, other.organizationID, other.glossaryID, []string{figures["Checkout"]})
	require.NoError(t, err)
	require.Zero(t, leftOut)
	require.Equal(t, glossarypicture.Picture{Filename: "pump.png", ContentType: "image/png", Content: pump}, pictures[figures["Checkout"]])
}

func TestImportPictureOfAnotherGlossaryIsLeftOut(t *testing.T) {
	f, other := newGlossaryFixture(t), newGlossaryFixture(t)
	f.seed(t)
	own, theirs := f.storePicture(t, pngBytes(t, 10)), other.storePicture(t, pngBytes(t, 20))
	f.exec(t, `update glossary_concepts set figure=$2 where glossary_id=$1 and primary_term='Cart'`, f.glossaryID, own)
	csv := func(cart, checkout string) []byte {
		return fmt.Appendf(nil, "locale,term,primaryTerm,figure\nen-US,Cart,Cart,%s\nen-US,Checkout,Checkout,%s\n", cart, checkout)
	}
	runID := f.importFile(t, "csv", "merge", csv(theirs, own))
	require.Equal(t, []string{"picture_missing"}, f.reportCodes(t, runID))
	require.Equal(t, map[string]string{"Cart": own, "Checkout": own}, f.figures(t))
	f.importFile(t, "csv", "merge", csv("", own))
	require.Equal(t, map[string]string{"Cart": "", "Checkout": own}, f.figures(t))
}

// The layouts other tools write: TBX 2 names the picture's data in groups, and a file can hold
// pictures that we don't take.
func TestImportPicturesOfOtherTools(t *testing.T) {
	f := newGlossaryFixture(t)
	encoded := base64.StdEncoding.EncodeToString(pngBytes(t, 30))
	entry := func(term, figure string) string {
		return `<termEntry>` + figure + `<langSet xml:lang="en-US"><tig><term>` + term + `</term></tig></langSet></termEntry>`
	}
	object := func(id, data string) string {
		return `<refObject id="` + id + `"><itemSet><itemGrp><item type="codePage">base64</item></itemGrp><itemGrp><item type="data">` + data + `</item></itemGrp></itemSet></refObject>`
	}
	body := `<martif type="TBX"><text><body>` +
		entry("Pump", `<descripGrp><descrip type="figure" target="#fid-pump">pump</descrip></descripGrp>`) +
		entry("Valve", `<descrip type="figure" target="fid-pump">valve.png</descrip>`) +
		entry("Drawing", `<descrip type="figure" target="fid-svg">drawing.svg</descrip>`) +
		entry("Gone", `<descrip type="figure" target="fid-gone">gone</descrip>`) +
		entry("Broken", `<descrip type="figure" target="fid-broken">broken</descrip>`) +
		entry("Linked", `<xref type="xGraphic" target="https://example.com/a.png">A</xref>`) +
		entry("Named", `<descrip type="figure">figure-7</descrip>`) +
		`</body><back><refObjectList type="binaryData">` +
		object("fid-pump", "\n "+encoded[:20]+"\n "+encoded[20:]+"\n") +
		object("fid-svg", base64.StdEncoding.EncodeToString([]byte("<svg/>"))) +
		object("fid-broken", "%%%") +
		`</refObjectList></back></text></martif>`
	previewID := f.importFile(t, "tbx", "preview", []byte(body))
	leftOut := map[string]string{}
	for _, picture := range f.preview(t, previewID).Pictures {
		leftOut[picture.Term] = picture.Code
	}
	require.Equal(t, map[string]string{"Drawing": "picture_unsupported", "Gone": "picture_missing", "Broken": "picture_unsupported"}, leftOut)
	require.Equal(t, 0, f.state(t, previewID).Counts["skipped"], "the concepts are imported")

	runID := f.importFile(t, "tbx", "merge", []byte(body))
	require.Equal(t, []string{"picture_missing", "picture_unsupported", "picture_unsupported"}, f.reportCodes(t, runID))
	figures := f.figures(t)
	require.True(t, glossarypicture.IsFileID(figures["Pump"]))
	require.Equal(t, figures["Pump"], figures["Valve"])
	require.Equal(t, 1, f.pictureCount(t))
	for term, want := range map[string]string{"Drawing": "", "Gone": "", "Broken": "", "Linked": "https://example.com/a.png", "Named": "figure-7"} {
		require.Equal(t, want, figures[term], term)
	}
}

func TestExportReportsPicturesLeftOut(t *testing.T) {
	f := newGlossaryFixture(t)
	f.seed(t)
	content := pngBytes(t, 10)
	kept, big := f.storePicture(t, content), f.storePicture(t, pngBytes(t, 20))
	f.exec(t, `update stored_files set byte_size=$2 where id=$1`, big, glossarypicture.ExportMaxBytes+1)
	f.exec(t, `update glossary_concepts set figure=case primary_term when 'Cart' then $2 else $3 end where glossary_id=$1`, f.glossaryID, kept, big)
	exportID := f.queueRun(t, "export", "tbx", "create", "", `{}`)
	require.NoError(t, f.process(t, exportID, "export"))
	state := f.state(t, exportID)
	require.Equal(t, 1, state.Counts["picturesLeftOut"])
	require.Equal(t, []string{"pictures_left_out"}, f.reportCodes(t, exportID))
	file := f.readObject(t, *state.ResultKey)
	require.Contains(t, string(file), base64.StdEncoding.EncodeToString(content))

	want := f.figures(t)
	f.importFile(t, "tbx", "merge", file)
	require.Equal(t, want, f.figures(t), "a picture left out of the file stays with its concept")
	counts, err := json.Marshal(state.Counts)
	require.NoError(t, err)
	require.JSONEq(t, `{"concepts":2,"terms":3,"picturesLeftOut":1}`, string(counts))
}

// Hundreds of entries can show one picture of the file. Each must not hold its own copy.
func TestPictureOfManyConceptsIsDecodedOnce(t *testing.T) {
	encoded := base64.StdEncoding.EncodeToString(pngBytes(t, 30))
	pictures := map[string]*string{"fid": &encoded}
	entry := tbxEntry{Descrips: []tbxDescrip{{Type: "figure", Target: "fid"}}}
	var first, second interchangeConcept
	applyTBXFigure(&first, entry, pictures)
	applyTBXFigure(&second, entry, pictures)

	decoder := pictureDecoder{}
	a, b := decoder.decode(*first.Picture), decoder.decode(*second.Picture)
	require.Empty(t, a.code)
	require.Same(t, &a.picture.Content[0], &b.picture.Content[0])
}
