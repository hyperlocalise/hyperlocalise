package translationfileparser

import (
	"fmt"
	"maps"
	"math/rand/v2"
	"slices"
	"strings"
	"testing"
	"unicode"

	"github.com/stretchr/testify/require"
)

// TestRandomFilesKeepEveryString builds valid files from random pieces of each format and holds
// them to two rules: writing a file with its own strings changes none of them, and every
// translation is read back. A fuzzer changes bytes, so it seldom makes a file that is valid and
// unusual, such as an image inside a link. The files are the same on every run.
func TestRandomFilesKeepEveryString(t *testing.T) {
	const files = 300
	for _, tc := range []struct {
		format roundTripFormat
		part   string
		pieces filePieces
	}{
		{roundTripFormatNamed(t, "docx"), "word/document.xml", docxPieces},
		{roundTripFormatNamed(t, "pptx"), "ppt/slides/slide1.xml", pptxPieces},
		{officeAltTextFormat(t, "docx", ReadDOCXEntriesWithOptions), "word/document.xml", docxPieces},
		{officeAltTextFormat(t, "pptx", ReadPPTXEntriesWithOptions), "ppt/slides/slide1.xml", pptxPieces},
		{roundTripFormatNamed(t, "apple stringsdict"), "", stringsdictPieces},
		{roundTripFormatNamed(t, "liquid"), "", liquidPieces},
		{roundTripFormatNamed(t, "mdx"), "", mdxPieces},
		{jsonRoundTripFormat("en.json"), "", jsonPieces},
		{roundTripFormatNamed(t, "xlsx"), "xl/worksheets/sheet1.xml", nil},
	} {
		t.Run(tc.format.name, func(t *testing.T) {
			var sample []byte
			if tc.part != "" {
				sample = tc.format.sample(t)
			}
			read := 0
			for seed := range uint64(files) {
				random := rand.New(rand.NewPCG(seed, 0))
				text := ""
				if tc.pieces == nil {
					text = randomWorksheet(random)
				} else {
					text = tc.pieces.build(random, "file", 0)
				}
				content := []byte(text)
				if tc.part != "" {
					content = replaceZipPart(t, sample, tc.part, content)
				}
				source, err := tc.format.parse(content)
				if err != nil {
					continue
				}
				read += len(source)

				same, err := tc.format.marshal(content, maps.Clone(source))
				require.NoError(t, err, text)
				unchanged, err := tc.format.parse(same)
				require.NoError(t, err, text)
				require.Equal(t, source, unchanged, text)

				translated := make(map[string]string, len(source))
				for key, value := range source {
					// Spaces around a string belong to the file, not to its translation.
					trimmed := strings.TrimRightFunc(value, unicode.IsSpace)
					translated[key] = trimmed + "Zz" + value[len(trimmed):]
				}
				out, err := tc.format.marshal(content, maps.Clone(translated))
				require.NoError(t, err, text)
				got, err := tc.format.parse(out)
				require.NoError(t, err, text)
				if tc.format.contentKeyed {
					require.Equal(t, slices.Sorted(maps.Values(translated)), slices.Sorted(maps.Values(got)), text)
				} else {
					require.Equal(t, translated, got, text)
				}
			}
			require.Greater(t, read, files, "most random files must read")
		})
	}
}

// filePieces has the ways to write each piece of a file. «name» stands for one piece and
// «name*» for none to three. The first way of each piece is used once files get too deep.
type filePieces map[string][]string

const maxPieceDepth = 7

func (p filePieces) build(random *rand.Rand, name string, depth int) string {
	ways := p[name]
	way := ways[0]
	if depth <= maxPieceDepth {
		way = ways[random.IntN(len(ways))]
	}
	var out strings.Builder
	for {
		before, rest, found := strings.Cut(way, "«")
		out.WriteString(before)
		if !found {
			return out.String()
		}
		piece, after, _ := strings.Cut(rest, "»")
		way = after
		if piece == "unique" {
			fmt.Fprintf(&out, "%d", random.Uint64())
			continue
		}
		count := 1
		if many, ok := strings.CutSuffix(piece, "*"); ok {
			piece, count = many, random.IntN(4)
			if depth > maxPieceDepth {
				count = 0
			}
		}
		for range count {
			out.WriteString(p.build(random, piece, depth+1))
		}
	}
}

var xmlTextPieces = []string{"Hello", " world", "&amp; co", "é", "two\nlines", "", "1", "&#160;", "&lt;b&gt;", "\t", "🎉", "<![CDATA[raw <x>]]>", "&#xA;", "a  b", "."}

var xmlAttributePieces = []string{"A map", " of  it ", "&amp; co", "é", "two\nlines", "", "1", "&#xA;", "&lt;b&gt;", "&quot;", "&apos;", "🎉"}

// officeAltTextFormat is the Office format name, read with its alternative texts.
func officeAltTextFormat(t *testing.T, name string, read func([]byte, OfficeImportOptions) ([]OOXMLEntry, error)) roundTripFormat {
	format := roundTripFormatNamed(t, name)
	format.name += " with alternative text"
	format.parse = func(content []byte) (map[string]string, error) {
		entries, err := read(content, OfficeImportOptions{AltText: true})
		values, _ := ooxmlEntriesToMaps(entries)
		return values, err
	}
	return format
}

var docxPieces = filePieces{
	"file": {`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:v="urn:schemas-microsoft-com:vml"><w:body>«block»«block*»«block*»<w:sectPr/></w:body></w:document>`},
	"block": {
		`<w:p>«inline*»</w:p>`,
		`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>«inline»«inline*»</w:p>`,
		`<w:p>«inline»«inline»«inline»«inline*»</w:p>`,
		`<w:p/>`,
		`<w:tbl><w:tr><w:tc>«block*»</w:tc></w:tr></w:tbl>`,
		`<w:sdt><w:sdtContent>«block*»</w:sdtContent></w:sdt>`,
	},
	"inline": {
		`<w:r><w:t>«text»</w:t></w:r>`,
		`<w:r>«format»<w:t xml:space="preserve">«text»</w:t></w:r>`,
		`<w:r>«format»«content*»</w:r>`,
		`<w:hyperlink r:id="r1">«inline*»</w:hyperlink>`,
		`<w:hyperlink/>`,
		`<w:ins>«inline*»</w:ins>`,
		`<w:del><w:r><w:delText>deleted</w:delText></w:r></w:del>`,
		`<w:bookmarkStart w:id="1"/>`,
		`<w:bookmarkEnd w:id="1"/>`,
		`<w:proofErr/>`,
		`<w:fldSimple w:instr="PAGE">«inline*»</w:fldSimple>`,
		`<w:sdt><w:sdtContent>«inline*»</w:sdtContent></w:sdt>`,
		`<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>«inline*»<w:r><w:fldChar w:fldCharType="end"/></w:r>`,
		`<w:smartTag><w:smartTagPr/>«inline*»</w:smartTag>`,
		`<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><w:txbxContent>«block*»</w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict/></mc:Fallback></mc:AlternateContent></w:r>`,
		`<w:r><w:drawing><wp:docPr id="1" name="Picture" descr="«alt»«unique»"/><pic:cNvPr id="2" descr="«alt»«unique»"/></w:drawing></w:r>`,
		`<w:r><w:pict><v:shape title='«alt»«unique»' alt="«alt»«unique»"><v:textbox><w:txbxContent>«block*»</w:txbxContent></v:textbox></v:shape></w:pict></w:r>`,
	},
	"format":  {``, `<w:rPr><w:b/></w:rPr>`, `<w:rPr><w:i/><w:color w:val="FF0000"/></w:rPr>`, `<w:rPr/>`, `<w:rPr><w:lang w:val="en"/></w:rPr>`},
	"content": {`<w:t>«text»</w:t>`, `<w:tab/>`, `<w:br/>`, `<w:br w:type="page"/>`, `<w:cr/>`, `<w:noBreakHyphen/>`, `<w:softHyphen/>`, `<w:footnoteReference w:id="1"/>`, `<w:t/>`, `<w:lastRenderedPageBreak/>`},
	"text":    xmlTextPieces,
	"alt":     xmlAttributePieces,
}

var pptxPieces = filePieces{
	"file": {`<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><p:cSld><p:spTree>«shape»«shape*»</p:spTree></p:cSld></p:sld>`},
	"shape": {
		`<p:sp><p:nvSpPr><p:cNvPr id="1" name="Title &amp; more"/></p:nvSpPr><p:txBody><a:bodyPr/>«paragraph*»</p:txBody></p:sp>`,
		`<p:graphicFrame><a:tbl><a:tr><a:tc><a:txBody>«paragraph*»</a:txBody></a:tc></a:tr></a:tbl></p:graphicFrame>`,
		`<mc:AlternateContent><mc:Choice>«shape*»</mc:Choice><mc:Fallback/></mc:AlternateContent>`,
		`<p:grpSp>«shape*»</p:grpSp>`,
		`<p:sp><p:nvSpPr><p:cNvPr id="1" descr="«alt»«unique»" title='«alt»«unique»'><a:hlinkClick/></p:cNvPr></p:nvSpPr><p:txBody>«paragraph*»</p:txBody></p:sp>`,
	},
	"paragraph": {`<a:p>«inline*»</a:p>`, `<a:p><a:pPr lvl="1"/>«inline»«inline»«inline*»<a:endParaRPr lang="en"/></a:p>`, `<a:p/>`},
	"inline": {
		`<a:r><a:t>«text»</a:t></a:r>`,
		`<a:r><a:rPr lang="en" b="1"/><a:t>«text»</a:t></a:r>`,
		`<a:r><a:rPr><a:hlinkClick/></a:rPr><a:t>«text»</a:t></a:r>`,
		`<a:br/>`,
		`<a:br><a:rPr b="1"/></a:br>`,
		`<a:fld type="slidenum"><a:t>1</a:t></a:fld>`,
		`<a:r/>`,
	},
	"text": xmlTextPieces,
	"alt":  xmlAttributePieces,
}

var stringsdictPieces = filePieces{
	"file": {`<?xml version="1.0"?><plist version="1.0"><dict>«entry»«entry*»</dict></plist>`},
	"entry": {
		`<key>«key»</key><string>«text»</string>`,
		`<key>«key»</key><dict><key>NSStringLocalizedFormatKey</key><string>%#@count@«text»</string><key>count</key><dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string>«few»<key>one</key><string>«text»</string><key>other</key><string>«text»</string></dict></dict>`,
		`<key>«key»</key><array><string>«text»</string></array>`,
		`<key>«key»</key><true/>`,
		`<key>«key»</key><string/>`,
		`<!-- comment -->`,
		`<key>«key»</key><dict>«entry*»</dict>`,
	},
	"few":  {``, `<key>few</key><string>«text»</string>`},
	"key":  {"key«unique»", "a.b«unique»", "%d &amp; «unique»", " padded«unique» "},
	"text": xmlTextPieces,
}

var liquidPieces = filePieces{
	"file": {`«node»«node*»«node*»`},
	"node": {
		"«text»", `<p>«node*»</p>`, `<b>«node*»</b>`, `{{ x | t: 'a' }}`, `{% if a %}«node*»{% endif %}`,
		`<img alt="«attribute»">`, `<img alt='«attribute»' src=x />`, `<a href="{{ url }}">«node*»</a>`,
		`<div class="{% if x %}y{% endif %}">«node*»</div>`, `{% raw %}{{ no }}{% endraw %}`, `<br>`, `<br/>`,
		`<script>var a = "<p>x</p>";</script>`, `<style>p{}</style>`, `<!-- comment -->`,
		`{% comment %} hi {% endcomment %}`, `<input placeholder="«attribute»">`, `</p>`, `<li>«node»`,
		`<table><tr><td>«node*»</td></tr></table>`, `<svg><text>«text»</text></svg>`,
		`<p title="«attribute»">«text»</p>`, `{%- assign a = "%}" -%}`,
	},
	"attribute": {"Alt", "{{ x }} y", "&amp; z", "é", ""},
	"text":      {"Hello", "world", "&amp; co", "é", "two\nlines", "1", "a < b", "🎉", "50%"},
}

var mdxPieces = filePieces{
	"file": {"«block»\n\n«block»", "«block»\n\n«block»\n\n«block»", "---\ntitle: «text»\n---\n\n«block»"},
	"block": {
		"«inline»«inline*»\n", "# «inline»\n", "- «inline»\n- «inline»\n", "1. «inline»\n   - «inline»\n", "> «inline»\n",
		"```js\nx < 1\n```\n", "<Note>\n«block»\n</Note>\n", "<Note a={{x: 1}}>«inline»</Note>\n", "import A from 'a'\n",
		"export const a = {\n b: 1\n}\n", "{/* comment */}\n", "***\n", "<Tabs items={['a', 'b']}>\n  <Tab>«inline»</Tab>\n</Tabs>\n",
		"    code\n", "[ref]: http://example.com 'Title'\n", "<br />\n", "- [ ] «inline»\n",
	},
	"inline": {
		"«text»", "**«inline»**", "_«text»_", "`code`", "[«inline»](http://example.com)", "![«text»](x.png)", "{a.b}", "<B>«text»</B>",
		`<Icon name="x"/>`, "~~«text»~~", `\*`, "[^1]", "&amp;",
	},
	"text": {"Hello", "world", "é", "a_b", "1", "🎉", "x {y} z", "5 > 3", `"q"`},
}

var jsonPieces = filePieces{
	"file":   {`{«member»}`, `{«member»,«member»}`, `{«member»,«member»,«member»}`},
	"member": {`"«key»":"«text»"`, `"«key»":{«member»}`, `"«key»":{«member»,«member»}`, `"«key»":[«value»,«value»]`, `"«key»":[]`, `"«key»":1`, `"«key»":{}`, `"«key»":{"defaultMessage":"«text»"}`},
	"value":  {`"«text»"`, `null`, `{«member»}`, `[«value»]`, `1.50`, `[«value»,«value»]`},
	"key":    {"a", "b", "a.b", "b.a", "b.c", "", "c[0]", "c", ".", "[0]", "d]", "a[", "Ends with a dot.", "x..y", "\\u0061", "é", "a.b.c", "0", "defaultMessage"},
	"text":   {"Hello", "", "<b>x</b> &", "a\\nb", "\\\"q\\\"", "\\u2028", "é", "/* no */", "// no", ",}"},
}

// randomWorksheet writes rows and cells in order, as Excel requires, with or without the cell
// addresses some tools leave out.
func randomWorksheet(random *rand.Rand) string {
	pick := func(ways ...string) string { return ways[random.IntN(len(ways))] }
	var out strings.Builder
	out.WriteString(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`)
	addressed := random.IntN(3) > 0
	row := 0
	for range 1 + random.IntN(5) {
		row++
		if addressed {
			row += random.IntN(2)
			fmt.Fprintf(&out, `<row r="%d">`, row)
		} else {
			out.WriteString("<row>")
		}
		column := 0
		for range random.IntN(5) {
			address := ""
			if addressed {
				column += random.IntN(2)
				address = fmt.Sprintf(` r="%c%d"`, 'A'+column, row)
			}
			column++
			text := pick(xmlTextPieces...)
			if row == 1 {
				text = pick("Key", "English", "French", "Notes", "en", "Max length", "", "Other")
			}
			cell := "<c" + address
			out.WriteString(pick(
				cell+` t="inlineStr"><is><t>`+text+`</t></is></c>`,
				cell+` t="inlineStr"><is><r><t>`+text+`</t></r><r><rPr><b/></rPr><t>`+text+`</t></r></is></c>`,
				cell+` t="str"><v>`+text+`</v></c>`,
				cell+` t="s"><v>`+pick("0", "1", "2", "99")+`</v></c>`,
				cell+` t="str"><f>A1</f><v>calculated</v></c>`,
				cell+`><v>1</v></c>`,
				cell+` t="b"><v>1</v></c>`,
				cell+` t="e"><v>#REF!</v></c>`,
				cell+`/>`,
			))
		}
		out.WriteString("</row>")
	}
	out.WriteString("</sheetData></worksheet>")
	return out.String()
}
