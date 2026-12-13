package translationfileparser

import (
	"fmt"
	"regexp"
	"strings"
	"sync"
)

// ooxmlLanguagePatterns caches the patterns built from element and attribute names, which the
// writers below look up once per tag of a part.
var ooxmlLanguagePatterns sync.Map

func cachedPattern(expr string) *regexp.Regexp {
	if cached, ok := ooxmlLanguagePatterns.Load(expr); ok {
		return cached.(*regexp.Regexp)
	}
	compiled := regexp.MustCompile(expr)
	ooxmlLanguagePatterns.Store(expr, compiled)
	return compiled
}

// Marking a translated Word or PowerPoint file, or an HTML page, as written in the target
// language: proofing tools and fonts follow the language set on its text, and a right-to-left
// language reads right to left. The web app's ooxml-language.ts and html-document-language.ts
// make the same changes for the downloads it writes.

var (
	docxLanguagePart   = regexp.MustCompile(`^word/[^/]+\.xml$`)
	pptxLanguagePart   = regexp.MustCompile(`^ppt/(?:presentation|slides/slide\d+|slideLayouts/slideLayout\d+|slideMasters/slideMaster\d+|notesSlides/notesSlide\d+)\.xml$`)
	pptxDirectionPart  = regexp.MustCompile(`^ppt/(?:slides/slide\d+|notesSlides/notesSlide\d+)\.xml$`)
	docxLangTag        = regexp.MustCompile(`<w:lang\b[^>]*>`)
	pptxRunPropsTag    = regexp.MustCompile(`<a:(?:rPr|endParaRPr|defRPr)\b[^>]*>`)
	pptxParagraphProps = regexp.MustCompile(`<a:pPr\b[^>]*>`)
	pptxBareParagraph  = regexp.MustCompile(`<a:p>(<a:pPr[\s/>])?`)
	tagEnd             = regexp.MustCompile(`\s*(/?)>$`)
	htmlStartTag       = regexp.MustCompile(`(?i)<html(?:[\s/][^>]*)?>`)
)

// rtlLanguages are the languages written right to left, by their language subtag.
var rtlLanguages = map[string]struct{}{
	"ar": {}, "fa": {}, "he": {}, "iw": {}, "ur": {}, "ps": {}, "sd": {}, "yi": {}, "dv": {}, "ckb": {}, "ug": {},
}

// IsRTLLocale reports whether locale is written right to left: its language is, or its script
// subtag is Arabic or Hebrew.
func IsRTLLocale(locale string) bool {
	parts := strings.Split(strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-")), "-")
	if _, ok := rtlLanguages[parts[0]]; ok {
		return true
	}
	for _, part := range parts[1:] {
		if part == "arab" || part == "hebr" {
			return true
		}
	}
	return false
}

func officeLanguageTag(locale string) string {
	return strings.ReplaceAll(strings.TrimSpace(locale), "_", "-")
}

func escapeXMLAttrValue(value string) string {
	return strings.NewReplacer("&", "&amp;", `"`, "&quot;", "<", "&lt;", ">", "&gt;").Replace(value)
}

// setXMLTagAttr sets an attribute on one start or empty-element tag, adding it when the tag has
// none. name is matched case-insensitively when caseless is set (HTML), keeping the tag's
// spelling of it.
func setXMLTagAttr(tag, name, value string, caseless bool) string {
	flags := ""
	if caseless {
		flags = "(?i)"
	}
	escaped := escapeXMLAttrValue(value)
	existing := cachedPattern(flags + `(\s` + regexp.QuoteMeta(name) + `\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s"'>/]+)`)
	if loc := existing.FindStringSubmatchIndex(tag); loc != nil {
		return tag[:loc[3]] + `"` + escaped + `"` + tag[loc[1]:]
	}
	loc := tagEnd.FindStringSubmatchIndex(tag)
	if loc == nil {
		return tag
	}
	return tag[:loc[0]] + " " + name + `="` + escaped + `"` + tag[loc[2]:loc[3]] + ">"
}

// insertInOrder inserts snippet into inner before the first child named in before, or at its end.
func insertInOrder(inner string, before []string, snippet string) string {
	at := len(inner)
	for _, name := range before {
		re := cachedPattern(`<` + regexp.QuoteMeta(name) + `[\s/>]`)
		if loc := re.FindStringIndex(inner); loc != nil && loc[0] < at {
			at = loc[0]
		}
	}
	return inner[:at] + snippet + inner[at:]
}

// withElementInner replaces the inner XML of the first <name>…</name> in xml; ok is false when
// there is none. An empty element is given content.
func withElementInner(xml, name string, update func(string) string) (string, bool) {
	open := cachedPattern(`<` + regexp.QuoteMeta(name) + `(?:\s[^>]*)?(/?)>`)
	loc := open.FindStringSubmatchIndex(xml)
	if loc == nil {
		return xml, false
	}
	start := loc[1]
	if loc[3] > loc[2] {
		opened := tagEnd.ReplaceAllString(xml[loc[0]:loc[1]], ">")
		return xml[:loc[0]] + opened + update("") + "</" + name + ">" + xml[start:], true
	}
	closeAt := strings.Index(xml[start:], "</"+name+">")
	if closeAt < 0 {
		return xml, false
	}
	closeAt += start
	return xml[:start] + update(xml[start:closeAt]) + xml[closeAt:], true
}

func hasElement(xml, name string) bool {
	return cachedPattern(`<` + regexp.QuoteMeta(name) + `[\s/>]`).MatchString(xml)
}

var (
	rprAfterRTL  = []string{"w:cs", "w:em", "w:lang", "w:eastAsianLayout", "w:specVanish", "w:oMath"}
	rprAfterLang = []string{"w:eastAsianLayout", "w:specVanish", "w:oMath"}
	pprAfterBidi = []string{
		"w:adjustRightInd", "w:snapToGrid", "w:spacing", "w:ind", "w:contextualSpacing",
		"w:mirrorIndents", "w:suppressOverlap", "w:jc", "w:textDirection", "w:textAlignment",
		"w:textboxTightWrap", "w:outlineLvl", "w:divId", "w:cnfStyle", "w:rPr", "w:sectPr", "w:pPrChange",
	}
)

// docxLanguageAttr is the w:lang attribute Word reads for the language: w:bidi for a
// right-to-left script, w:val otherwise.
func docxLanguageAttr(rtl bool) string {
	if rtl {
		return "w:bidi"
	}
	return "w:val"
}

func setDOCXPartLanguage(xml, locale string) string {
	attr := docxLanguageAttr(IsRTLLocale(locale))
	return docxLangTag.ReplaceAllStringFunc(xml, func(tag string) string {
		return setXMLTagAttr(tag, attr, locale, false)
	})
}

// setDOCXStylesLanguage sets the document's default language in word/styles.xml, and for a
// right-to-left language its default paragraph and run direction.
func setDOCXStylesLanguage(xml, locale string) string {
	rtl := IsRTLLocale(locale)
	langAttr := docxLanguageAttr(rtl)
	styles := setDOCXPartLanguage(xml, locale)
	if !hasElement(styles, "w:docDefaults") {
		loc := regexp.MustCompile(`<w:styles(?:\s[^>]*)?>`).FindStringIndex(styles)
		if loc == nil {
			return styles
		}
		styles = styles[:loc[1]] + "<w:docDefaults></w:docDefaults>" + styles[loc[1]:]
	}
	updated, _ := withElementInner(styles, "w:docDefaults", func(defaults string) string {
		inner := defaults
		if !hasElement(inner, "w:rPrDefault") {
			inner = "<w:rPrDefault><w:rPr></w:rPr></w:rPrDefault>" + inner
		}
		inner, _ = withElementInner(inner, "w:rPrDefault", func(runDefault string) string {
			if hasElement(runDefault, "w:rPr") {
				return runDefault
			}
			return "<w:rPr></w:rPr>" + runDefault
		})
		inner, _ = withElementInner(inner, "w:rPr", func(props string) string {
			if rtl && !hasElement(props, "w:rtl") {
				props = insertInOrder(props, rprAfterRTL, "<w:rtl/>")
			}
			if !hasElement(props, "w:lang") {
				props = insertInOrder(props, rprAfterLang, `<w:lang `+langAttr+`="`+escapeXMLAttrValue(locale)+`"/>`)
			}
			return props
		})
		if !rtl {
			return inner
		}
		if !hasElement(inner, "w:pPrDefault") {
			inner += "<w:pPrDefault><w:pPr></w:pPr></w:pPrDefault>"
		}
		inner, _ = withElementInner(inner, "w:pPrDefault", func(paragraphDefault string) string {
			if hasElement(paragraphDefault, "w:pPr") {
				return paragraphDefault
			}
			return "<w:pPr></w:pPr>" + paragraphDefault
		})
		inner, _ = withElementInner(inner, "w:pPr", func(props string) string {
			if hasElement(props, "w:bidi") {
				return props
			}
			return insertInOrder(props, pprAfterBidi, "<w:bidi/>")
		})
		return inner
	})
	return updated
}

func setPPTXPartLanguage(xml, locale string) string {
	return pptxRunPropsTag.ReplaceAllStringFunc(xml, func(tag string) string {
		return setXMLTagAttr(tag, "lang", locale, false)
	})
}

func setPPTXPartRightToLeft(xml string) string {
	xml = pptxParagraphProps.ReplaceAllStringFunc(xml, func(tag string) string {
		return setXMLTagAttr(tag, "rtl", "1", false)
	})
	return pptxBareParagraph.ReplaceAllStringFunc(xml, func(match string) string {
		if match != "<a:p>" {
			return match
		}
		return `<a:p><a:pPr rtl="1"/>`
	})
}

// setOOXMLPackageLanguage adds to replacements the parts of pkg that need the target language,
// reading each from replacements when the translation already rewrote it.
func setOOXMLPackageLanguage(pkg *ooxmlPackage, replacements map[string][]byte, format, targetLocale string) error {
	locale := officeLanguageTag(targetLocale)
	if locale == "" {
		return nil
	}
	rtl := IsRTLLocale(locale)
	for name := range pkg.files {
		var update func(string) string
		switch {
		case format == docxFormat && docxLanguagePart.MatchString(name):
			if name == "word/styles.xml" {
				update = func(xml string) string { return setDOCXStylesLanguage(xml, locale) }
			} else {
				update = func(xml string) string { return setDOCXPartLanguage(xml, locale) }
			}
		case format == pptxFormat && pptxLanguagePart.MatchString(name):
			direction := rtl && pptxDirectionPart.MatchString(name)
			update = func(xml string) string {
				xml = setPPTXPartLanguage(xml, locale)
				if direction {
					xml = setPPTXPartRightToLeft(xml)
				}
				return xml
			}
		default:
			continue
		}
		content, ok := replacements[name]
		if !ok {
			read, found, err := pkg.read(name)
			if err != nil {
				return fmt.Errorf("%s: read %s: %w", format, name, err)
			}
			if !found {
				continue
			}
			content = read
		}
		if updated := update(string(content)); updated != string(content) {
			replacements[name] = []byte(updated)
		}
	}
	return nil
}

// SetHTMLDocumentLanguage marks a translated HTML page as written in locale: lang (and
// xml:lang, when the page has one) on its <html> element, and dir="rtl" for a right-to-left
// language. A page that set a direction and is translated into a left-to-right language gets
// dir="ltr". A fragment with no <html> element is returned as is.
func SetHTMLDocumentLanguage(content []byte, locale string) []byte {
	tag := officeLanguageTag(locale)
	if tag == "" {
		return content
	}
	loc := htmlStartTag.FindIndex(content)
	if loc == nil {
		return content
	}
	start := string(content[loc[0]:loc[1]])
	start = setXMLTagAttr(start, "lang", tag, true)
	if regexp.MustCompile(`(?i)\sxml:lang\s*=`).MatchString(start) {
		start = setXMLTagAttr(start, "xml:lang", tag, true)
	}
	if IsRTLLocale(tag) {
		start = setXMLTagAttr(start, "dir", "rtl", true)
	} else if regexp.MustCompile(`(?i)\sdir\s*=`).MatchString(start) {
		start = setXMLTagAttr(start, "dir", "ltr", true)
	}
	out := make([]byte, 0, len(content)+len(start))
	out = append(out, content[:loc[0]]...)
	out = append(out, start...)
	return append(out, content[loc[1]:]...)
}
