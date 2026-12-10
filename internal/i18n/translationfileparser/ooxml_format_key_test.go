package translationfileparser

import "testing"

func TestOOXMLFormatKeyIgnoresInvisibleProperties(t *testing.T) {
	same := []struct {
		name string
		a, b string
	}{
		{"no properties", ``, `<w:rPr></w:rPr>`},
		{"proofing language only", ``, `<w:rPr><w:lang w:val="en-GB" w:eastAsia="zh-CN"/></w:rPr>`},
		{"no proof", `<w:rPr><w:b/></w:rPr>`, `<w:rPr><w:b/><w:noProof/></w:rPr>`},
		{"font hint", `<w:rPr><w:b/></w:rPr>`, `<w:rPr><w:rFonts w:hint="eastAsia"/><w:b/></w:rPr>`},
		{"kerning", `<w:rPr><w:b/></w:rPr>`, `<w:rPr><w:b/><w:kern w:val="2"/></w:rPr>`},
		{"tracked formatting change", `<w:rPr><w:b/></w:rPr>`, `<w:rPr><w:b/><w:rPrChange w:id="1" w:author="A"><w:rPr/></w:rPrChange></w:rPr>`},
		{"element order", `<w:rPr><w:i/><w:b/></w:rPr>`, `<w:rPr><w:b/><w:i/></w:rPr>`},
		{"attribute order", `<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr>`, `<w:rPr><w:rFonts w:hAnsi="Arial" w:ascii="Arial"/></w:rPr>`},
		{"slide language and spell state", `<a:rPr b="1"/>`, `<a:rPr lang="en-US" altLang="zh-CN" b="1" dirty="0" err="1" noProof="1" smtClean="0"/>`},
		{"slide language only", ``, `<a:rPr lang="en-US"/>`},
	}
	for _, tc := range same {
		t.Run(tc.name, func(t *testing.T) {
			if a, b := ooxmlFormatKey([]byte(tc.a)), ooxmlFormatKey([]byte(tc.b)); a != b {
				t.Fatalf("keys differ\n a: %q\n b: %q", a, b)
			}
		})
	}
}

func TestOOXMLFormatKeyKeepsVisibleProperties(t *testing.T) {
	different := []struct {
		name string
		a, b string
	}{
		{"bold", ``, `<w:rPr><w:b/></w:rPr>`},
		{"bold and italic", `<w:rPr><w:b/></w:rPr>`, `<w:rPr><w:i/></w:rPr>`},
		{"bold turned off", `<w:rPr><w:b/></w:rPr>`, `<w:rPr><w:b w:val="0"/></w:rPr>`},
		{"colour", `<w:rPr><w:b/></w:rPr>`, `<w:rPr><w:b/><w:color w:val="C00000"/></w:rPr>`},
		{"font", `<w:rPr><w:rFonts w:ascii="Arial"/></w:rPr>`, `<w:rPr><w:rFonts w:ascii="Calibri"/></w:rPr>`},
		{"east asian font", `<w:rPr><w:rFonts w:eastAsia="SimSun"/></w:rPr>`, `<w:rPr><w:rFonts w:eastAsia="Microsoft YaHei"/></w:rPr>`},
		{"complex script size", `<w:rPr><w:szCs w:val="20"/></w:rPr>`, `<w:rPr><w:szCs w:val="28"/></w:rPr>`},
		{"character style", `<w:rPr><w:rStyle w:val="Strong"/></w:rPr>`, `<w:rPr><w:rStyle w:val="Emphasis"/></w:rPr>`},
		{"slide bold", `<a:rPr lang="en-US"/>`, `<a:rPr lang="en-US" b="1"/>`},
		{"slide fill", `<a:rPr><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:rPr>`, `<a:rPr><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill></a:rPr>`},
	}
	for _, tc := range different {
		t.Run(tc.name, func(t *testing.T) {
			if a, b := ooxmlFormatKey([]byte(tc.a)), ooxmlFormatKey([]byte(tc.b)); a == b {
				t.Fatalf("keys match: %q", a)
			}
		})
	}
}

func TestOOXMLFormatKeyFallsBackToBytesWhenUnreadable(t *testing.T) {
	if got := ooxmlFormatKey([]byte(`<w:rPr><w:b/>`)); got != `<w:rPr><w:b/>` {
		t.Fatalf("got %q", got)
	}
}
