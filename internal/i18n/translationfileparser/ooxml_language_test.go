package translationfileparser

import (
	"archive/zip"
	"bytes"
	"strings"
	"testing"
)

func zipParts(t *testing.T, parts map[string]string) []byte {
	t.Helper()
	var out bytes.Buffer
	writer := zip.NewWriter(&out)
	for name, content := range parts {
		entry, err := writer.Create(name)
		if err != nil {
			t.Fatalf("create %s: %v", name, err)
		}
		if _, err := entry.Write([]byte(content)); err != nil {
			t.Fatalf("write %s: %v", name, err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("close zip: %v", err)
	}
	return out.Bytes()
}

const languageTestDocument = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:rPr><w:lang w:val="en-US" w:eastAsia="ja-JP"/></w:rPr><w:t>Hello</w:t></w:r></w:p></w:body></w:document>`

const languageTestStyles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`

func TestMarshalDOCXForLocaleSetsTheTargetLanguage(t *testing.T) {
	template := zipParts(t, map[string]string{"word/document.xml": languageTestDocument, "word/styles.xml": languageTestStyles})
	out, err := MarshalDOCXForLocale(template, map[string]string{}, "fr_FR")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	parts := readZipParts(t, out)
	if got := string(parts["word/document.xml"]); !strings.Contains(got, `<w:lang w:val="fr-FR" w:eastAsia="ja-JP"/>`) {
		t.Fatalf("document language not set:\n%s", got)
	}
	styles := string(parts["word/styles.xml"])
	if !strings.Contains(styles, `<w:sz w:val="22"/><w:lang w:val="fr-FR"/></w:rPr>`) {
		t.Fatalf("default language not set:\n%s", styles)
	}
	if strings.Contains(styles, "w:bidi") || strings.Contains(styles, "w:rtl") {
		t.Fatalf("a left-to-right language got right-to-left defaults:\n%s", styles)
	}
}

func TestMarshalDOCXForLocaleReadsRightToLeftForArabic(t *testing.T) {
	template := zipParts(t, map[string]string{"word/document.xml": languageTestDocument, "word/styles.xml": languageTestStyles})
	out, err := MarshalDOCXForLocale(template, map[string]string{}, "ar-SA")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	parts := readZipParts(t, out)
	if got := string(parts["word/document.xml"]); !strings.Contains(got, `<w:lang w:val="en-US" w:eastAsia="ja-JP" w:bidi="ar-SA"/>`) {
		t.Fatalf("complex-script language not set:\n%s", got)
	}
	styles := string(parts["word/styles.xml"])
	for _, want := range []string{
		`<w:rPr><w:rFonts w:ascii="Calibri"/><w:sz w:val="22"/><w:rtl/><w:lang w:bidi="ar-SA"/></w:rPr>`,
		`<w:pPr><w:bidi/><w:spacing w:after="160"/></w:pPr>`,
	} {
		if !strings.Contains(styles, want) {
			t.Fatalf("styles missing %s:\n%s", want, styles)
		}
	}
}

func TestMarshalDOCXForLocaleAddsDocDefaultsWhenTheStylesHaveNone(t *testing.T) {
	styles := `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:styleId="Normal"/></w:styles>`
	got := setDOCXStylesLanguage(styles, "he-IL")
	want := `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rtl/><w:lang w:bidi="he-IL"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:bidi/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:styleId="Normal"/></w:styles>`
	if got != want {
		t.Fatalf("got:\n%s\nwant:\n%s", got, want)
	}
}

func TestMarshalPPTXForLocaleSetsLanguageAndDirection(t *testing.T) {
	slide := `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>Hello</a:t></a:r></a:p><a:p><a:pPr algn="l"/><a:r><a:rPr/><a:t>World</a:t></a:r><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`
	presentation := `<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:defaultTextStyle><a:lvl1pPr><a:defRPr lang="en-US"/></a:lvl1pPr></p:defaultTextStyle></p:presentation>`
	template := zipParts(t, map[string]string{"ppt/presentation.xml": presentation, "ppt/slides/slide1.xml": slide})

	out, err := MarshalPPTXForLocale(template, map[string]string{}, "de-DE")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	parts := readZipParts(t, out)
	got := string(parts["ppt/slides/slide1.xml"])
	if strings.Contains(got, "en-US") || strings.Count(got, `lang="de-DE"`) != 3 || strings.Contains(got, "rtl") {
		t.Fatalf("slide language not set:\n%s", got)
	}
	if !strings.Contains(string(parts["ppt/presentation.xml"]), `<a:defRPr lang="de-DE"/>`) {
		t.Fatalf("presentation default language not set:\n%s", parts["ppt/presentation.xml"])
	}

	out, err = MarshalPPTXForLocale(template, map[string]string{}, "fa-IR")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	got = string(readZipParts(t, out)["ppt/slides/slide1.xml"])
	for _, want := range []string{`<a:p><a:pPr rtl="1"/><a:r>`, `<a:pPr algn="l" rtl="1"/>`, `<a:rPr lang="fa-IR" dirty="0"/>`} {
		if !strings.Contains(got, want) {
			t.Fatalf("slide missing %s:\n%s", want, got)
		}
	}
}

func TestMarshalDOCXWithoutALocaleKeepsTheLanguage(t *testing.T) {
	template := zipParts(t, map[string]string{"word/document.xml": languageTestDocument})
	out, err := MarshalDOCX(template, map[string]string{})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if !bytes.Equal(out, template) {
		t.Fatalf("a file with nothing to change was rewritten")
	}
}

func TestSetHTMLDocumentLanguage(t *testing.T) {
	tests := []struct{ name, html, locale, want string }{
		{"sets lang", "<!DOCTYPE html>\n<html lang=\"en\"><head></head></html>", "fr-FR", "<!DOCTYPE html>\n<html lang=\"fr-FR\"><head></head></html>"},
		{"adds lang and rtl", "<html><body>Hi</body></html>", "ar", `<html lang="ar" dir="rtl"><body>Hi</body></html>`},
		{"unquoted and upper case", "<HTML LANG=en DIR=rtl>", "de", `<HTML LANG="de" DIR="ltr">`},
		{"xhtml xml:lang", `<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">`, "he-IL", `<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="he-IL" lang="he-IL" dir="rtl">`},
		{"fragment", "<p>Hello</p>", "fr", "<p>Hello</p>"},
		{"htmlish element", "<htmlx><html lang=\"en\">", "fr", "<htmlx><html lang=\"fr\">"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := string(SetHTMLDocumentLanguage([]byte(tc.html), tc.locale)); got != tc.want {
				t.Fatalf("got:\n%s\nwant:\n%s", got, tc.want)
			}
		})
	}
}

func TestIsRTLLocale(t *testing.T) {
	for locale, want := range map[string]bool{"ar": true, "he-IL": true, "fa_IR": true, "ur-PK": true, "pa-Arab": true, "en": false, "fr-FR": false, "": false} {
		if got := IsRTLLocale(locale); got != want {
			t.Errorf("IsRTLLocale(%q) = %v, want %v", locale, got, want)
		}
	}
}
