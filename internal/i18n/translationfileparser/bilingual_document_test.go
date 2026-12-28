package translationfileparser

import (
	"archive/zip"
	"bytes"
	"io"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const tradosDocument = `<?xml version="1.0" encoding="utf-8"?><xliff xmlns:sdl="http://sdl.com/FileTypes/SdlXliff/1.0" xmlns="urn:oasis:names:tc:xliff:document:1.2" version="1.2" sdl:version="1.0"><file original="menu.docx" datatype="x-sdlfilterframework2" source-language="en-US" target-language="fr-FR"><body>
<trans-unit id="lockTU_1" translate="no"><source>v1.0</source></trans-unit>
<trans-unit id="menu"><source>Soup. Bread. Cheese. Wine.</source><seg-source><g id="1"><mrk mtype="seg" mid="1">Soup.</mrk> <mrk mtype="seg" mid="2">Bread.</mrk> <mrk mtype="seg" mid="3 a">Cheese.</mrk> <mrk mtype="seg" mid="4">Wine.</mrk></g></seg-source><target><g id="1"><mrk mtype="seg" mid="1">Soupe.</mrk> <mrk mtype="seg" mid="2"><mrk mtype="x-sdl-comment" sdl:cid="c1">Pain</mrk><mrk mtype="x-sdl-deleted" sdl:revid="r1">s</mrk>.</mrk> <mrk mtype="seg" mid="3 a">Fromage.</mrk> <mrk mtype="seg" mid="4"/></g></target><sdl:seg-defs><sdl:seg id="1" conf="ApprovedSignOff" origin="tm" origin-system="Main" percent="100" text-match="SourceAndTarget"/><sdl:seg id="2" conf="Draft" origin="tm" origin-system="Main" percent="80"><sdl:value key="created_by">Ann</sdl:value></sdl:seg><sdl:seg id="3_x0020_a" conf="Translated" locked="true"/><sdl:seg id="4"/></sdl:seg-defs></trans-unit>
<trans-unit id="price"><source><g id="5">Only <x id="6"/> left</g></source><seg-source><g id="5"><mrk mtype="seg" mid="5">Only <x id="6"/> left</mrk></g></seg-source><sdl:seg-defs><sdl:seg id="5"/></sdl:seg-defs></trans-unit>
<trans-unit id="image"><source><x id="7"/></source><seg-source><mrk mtype="seg" mid="6"><x id="7"/></mrk></seg-source><target><mrk mtype="seg" mid="6"><x id="7"/></mrk></target><sdl:seg-defs><sdl:seg id="6"/></sdl:seg-defs></trans-unit>
</body></file></xliff>`

const memoQDocument = `<?xml version="1.0" encoding="UTF-8"?><xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2" xmlns:mq="MQXliff"><file original="a.html" source-language="en" target-language="fr" datatype="x-html"><body>
<trans-unit id="1" mq:status="ManuallyConfirmed"><source xml:space="preserve">Hello</source><target xml:space="preserve">Bonjour</target><mq:historical-unit><source>Hi</source><target>Salut</target></mq:historical-unit></trans-unit>
<trans-unit id="2" mq:status="Pretranslated" mq:locked="locked"><source xml:space="preserve">Name</source><target xml:space="preserve">Nom</target></trans-unit>
<trans-unit id="3" mq:status="NotStarted"><source xml:space="preserve"><bpt id="1">{}</bpt>Bye<ept id="1">{}</ept></source><target xml:space="preserve"></target></trans-unit>
</body></file><file original="b.html" source-language="en" target-language="fr" datatype="x-html"><body>
<trans-unit id="1" mq:status="Rejected"><source xml:space="preserve">Hello</source><target xml:space="preserve">Coucou</target></trans-unit>
</body></file></xliff>`

func TestReadBilingualDocumentReadsTradosStatusAndLocks(t *testing.T) {
	document, err := ReadBilingualDocument([]byte(tradosDocument))
	require.NoError(t, err)

	assert.Equal(t, BilingualDocument{
		SourceLocale: "en-US",
		TargetLocale: "fr-FR",
		Segments: []BilingualSegment{
			{Key: "menu#segment=1", Source: "Soup.", Target: "Soupe.", Status: BilingualConfirmed},
			{Key: "menu#segment=2", Source: "Bread.", Target: "Pain.", Status: BilingualDraft},
			{Key: "menu#segment=3+a", Source: "Cheese.", Target: "Fromage.", Status: BilingualConfirmed, Locked: true},
			{Key: "menu#segment=4", Source: "Wine.", Status: BilingualUntranslated},
			{Key: "price", Source: `Only <x id="6"></x> left`, Status: BilingualUntranslated},
		},
	}, document)
}

func TestReadBilingualDocumentReadsMemoQStatusAndLocks(t *testing.T) {
	document, err := ReadBilingualDocument([]byte(memoQDocument))
	require.NoError(t, err)

	assert.Equal(t, []BilingualSegment{
		{Key: "1", Source: "Hello", Target: "Bonjour", Status: BilingualConfirmed},
		{Key: "2", Source: "Name", Target: "Nom", Status: BilingualDraft, Locked: true},
		{Key: "3", Source: `<bpt id="1">{}</bpt>Bye<ept id="1">{}</ept>`, Status: BilingualUntranslated},
		{Key: "file2:1", Source: "Hello", Target: "Coucou", Status: BilingualDraft},
	}, document.Segments)
}

func TestBilingualDocumentIngestReturnsSourceText(t *testing.T) {
	entries, err := NewDefaultStrategy().ParseIngestEntries("menu.sdlxliff", []byte(tradosDocument), "")
	require.NoError(t, err)

	require.Len(t, entries, 5, "the image has nothing to translate")
	assert.Equal(t, "Bread.", entries["menu#segment=2"].Text)
	assert.Equal(t, 2, entries["menu#segment=2"].Position)
}

func TestMarshalBilingualDocumentKeepsUnchangedFile(t *testing.T) {
	for name, source := range map[string]string{"trados": tradosDocument, "memoq": memoQDocument} {
		t.Run(name, func(t *testing.T) {
			document, err := ReadBilingualDocument([]byte(source))
			require.NoError(t, err)
			values := make(map[string]string)
			for _, segment := range document.Segments {
				if segment.Target != "" {
					values[segment.Key] = segment.Target
				}
			}

			out, err := MarshalBilingualDocument([]byte(source), values, nil, "fr")

			require.NoError(t, err)
			assert.Equal(t, source, string(out))
		})
	}
}

func TestMarshalBilingualDocumentWritesTradosTranslations(t *testing.T) {
	out, _, err := MarshalTargetFromSourceWithOptions("menu.sdlxliff", []byte(tradosDocument), map[string]string{
		"menu#segment=1":   "Soupe.",
		"menu#segment=2":   "Baguette.",
		"menu#segment=3+a": "Brie.",
		"menu#segment=4":   "Vin.",
		"price":            `Plus que <x id="6"></x>`,
	}, "en", "fr", TargetFromSourceOptions{ApprovedKeys: []string{"menu#segment=1", "menu#segment=4"}})
	require.NoError(t, err)
	written := string(out)

	assert.Contains(t, written, `target-language="fr-FR"`)
	assert.Contains(t, written, `<sdl:seg id="1" conf="ApprovedSignOff" origin="tm" origin-system="Main" percent="100" text-match="SourceAndTarget"/>`,
		"an unchanged translation keeps its sign-off")
	assert.Contains(t, written, `<mrk mtype="seg" mid="2"><mrk mtype="x-sdl-comment" sdl:cid="c1">Baguette.</mrk></mrk>`)
	assert.Contains(t, written, `<sdl:seg id="2" conf="Draft" origin="interactive"><sdl:value key="created_by">Ann</sdl:value></sdl:seg>`)
	assert.Contains(t, written, `<mrk mtype="seg" mid="3 a">Fromage.</mrk>`, "a locked segment stays")
	assert.Contains(t, written, `<mrk mtype="seg" mid="4">Vin.</mrk>`)
	assert.Contains(t, written, `<sdl:seg id="4" conf="Translated" origin="interactive"/>`)
	assert.Contains(t, written, `</seg-source><target><g id="5"><mrk mtype="seg" mid="5">Plus que <x id="6"></x></mrk></g></target>`)
	assert.Contains(t, written, `<sdl:seg id="5" conf="Draft" origin="interactive"/>`)
}

func TestMarshalBilingualDocumentConfirmsApprovedText(t *testing.T) {
	out, err := MarshalBilingualDocument([]byte(tradosDocument), map[string]string{"menu#segment=2": "Pain."},
		map[string]struct{}{"menu#segment=2": {}}, "fr-FR")
	require.NoError(t, err)

	assert.Contains(t, string(out), `<sdl:seg id="2" conf="Translated" origin="tm" origin-system="Main" percent="80">`)
	assert.Contains(t, string(out), `sdl:revid="r1"`, "the text is the same, so its tracked changes stay")
}

func TestMarshalBilingualDocumentWritesMemoQTranslations(t *testing.T) {
	out, err := MarshalBilingualDocument([]byte(memoQDocument), map[string]string{
		"1": "Salut & bonjour", "2": "Prénom", "3": `<bpt id="1">{}</bpt>Au revoir<ept id="1">{}</ept>`, "file2:1": "Bonjour",
	}, map[string]struct{}{"3": {}, "file2:1": {}}, "fr")
	require.NoError(t, err)
	written := string(out)

	assert.Contains(t, written, `<trans-unit id="1" mq:status="PartiallyEdited"><source xml:space="preserve">Hello</source><target xml:space="preserve">Salut &amp; bonjour</target><mq:historical-unit><source>Hi</source><target>Salut</target>`)
	assert.Contains(t, written, `mq:locked="locked"><source xml:space="preserve">Name</source><target xml:space="preserve">Nom</target>`)
	assert.Contains(t, written, `<trans-unit id="3" mq:status="ManuallyConfirmed">`)
	assert.Contains(t, written, `Au revoir`)
	assert.Contains(t, written, `<trans-unit id="1" mq:status="ManuallyConfirmed"><source xml:space="preserve">Hello</source><target xml:space="preserve">Bonjour</target>`)
}

func TestMarshalBilingualDocumentClearsAnotherLanguage(t *testing.T) {
	out, err := MarshalBilingualDocument([]byte(tradosDocument), map[string]string{"menu#segment=3+a": "Käse."}, nil, "de")
	require.NoError(t, err)
	document, err := ReadBilingualDocument(out)
	require.NoError(t, err)

	assert.Equal(t, "de", document.TargetLocale)
	for _, segment := range document.Segments {
		assert.False(t, segment.Locked, segment.Key)
		if segment.Key == "menu#segment=3+a" {
			assert.Equal(t, "Käse.", segment.Target)
			assert.Equal(t, BilingualDraft, segment.Status)
			continue
		}
		assert.Empty(t, segment.Target, segment.Key)
		assert.Equal(t, BilingualUntranslated, segment.Status, segment.Key)
	}
	assert.NotContains(t, string(out), "ApprovedSignOff")
}

func TestMarshalBilingualDocumentRefusesLostTags(t *testing.T) {
	_, err := MarshalBilingualDocument([]byte(tradosDocument), map[string]string{"price": "Plus que deux"}, nil, "fr")
	require.ErrorContains(t, err, `segment "price"`)
}

func TestMarshalBilingualDocumentRebuildsMissingTargetSegments(t *testing.T) {
	source := strings.Replace(tradosDocument, ` <mrk mtype="seg" mid="4"/>`, "", 1)
	out, err := MarshalBilingualDocument([]byte(source), map[string]string{"menu#segment=4": "Vin."}, nil, "fr")
	require.NoError(t, err)

	assert.Contains(t, string(out), `<mrk mtype="seg" mid="3 a">Fromage.</mrk> <mrk mtype="seg" mid="4">Vin.</mrk></g></target>`)
	assert.Contains(t, string(out), `<mrk mtype="seg" mid="1">Soupe.</mrk>`)
}

func TestBilingualDocumentRefusesUnsegmentedTradosFile(t *testing.T) {
	source := `<xliff xmlns:sdl="http://sdl.com/FileTypes/SdlXliff/1.0" xmlns="urn:oasis:names:tc:xliff:document:1.2" version="1.2" sdl:version="1.0"><file source-language="en-US"><body><trans-unit id="a"><source>Hello</source></trans-unit></body></file></xliff>`
	_, err := (BilingualDocumentParser{}).Parse([]byte(source))
	require.ErrorIs(t, err, ErrBilingualDocumentNotSegmented)
}

func TestBilingualDocumentKeepsMemoQArchive(t *testing.T) {
	var archive bytes.Buffer
	writer := zip.NewWriter(&archive)
	for _, file := range []struct{ name, content string }{{"document.mqxliff", memoQDocument}, {"skeleton.xml", "<skeleton/>"}} {
		entry, err := writer.Create(file.name)
		require.NoError(t, err)
		_, err = entry.Write([]byte(file.content))
		require.NoError(t, err)
	}
	require.NoError(t, writer.Close())

	out, err := MarshalTargetFromSource("a.mqxlz", archive.Bytes(), map[string]string{"file2:1": "Bonjour"}, "en", "fr")
	require.NoError(t, err)

	reader, err := zip.NewReader(bytes.NewReader(out), int64(len(out)))
	require.NoError(t, err)
	require.Len(t, reader.File, 2)
	skeleton, err := reader.File[1].Open()
	require.NoError(t, err)
	content, err := io.ReadAll(skeleton)
	require.NoError(t, err)
	assert.Equal(t, "<skeleton/>", string(content))
	document, err := ReadBilingualDocument(out)
	require.NoError(t, err)
	assert.Equal(t, "Bonjour", document.Segments[3].Target)
}

func TestBilingualDocumentRefusesOtherArchives(t *testing.T) {
	var archive bytes.Buffer
	writer := zip.NewWriter(&archive)
	_, err := writer.Create("word/document.xml")
	require.NoError(t, err)
	require.NoError(t, writer.Close())

	_, err = ReadBilingualDocument(archive.Bytes())
	require.ErrorContains(t, err, "no .mqxliff document")
}

func TestSameBilingualLanguage(t *testing.T) {
	assert.True(t, sameBilingualLanguage("fr", "fr-FR"))
	assert.True(t, sameBilingualLanguage("fr_FR", "fr-fr"))
	assert.True(t, sameBilingualLanguage("zh-CN", "zh-Hans"))
	assert.False(t, sameBilingualLanguage("zh-CN", "zh-TW"))
	assert.False(t, sameBilingualLanguage("fr-FR", "fr-CA"))
	assert.False(t, sameBilingualLanguage("fr", "de"))
}
