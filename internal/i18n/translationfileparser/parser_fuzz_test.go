package translationfileparser

import "testing"

// These fuzz targets cover formats users upload directly. Each checks that
// parsing never panics and that writing the parsed values back into the same
// template also never panics.

func FuzzAsciiDocParseMarshal(f *testing.F) {
	f.Add([]byte(generateLargeAsciiDoc(2)))
	f.Add([]byte("= Title\n\n|===\n|a |b\n"))
	f.Add([]byte("link:x[y\n+mono+ pass:[x] image::a.png[b]\n"))
	f.Fuzz(func(t *testing.T, content []byte) {
		values, err := AsciiDocParser{}.Parse(content)
		if err != nil {
			return
		}
		_ = MarshalAsciiDoc(content, values)
		_ = ParseAsciiDocDocumentIR(content)
	})
}

func FuzzHTMLParseMarshal(f *testing.F) {
	f.Add(generateLargeHTML(2))
	f.Add([]byte("<p>Hi <b>there</p><img alt=x>"))
	f.Add([]byte("<script><p>not text</p></script><!-- <p>c</p> -->"))
	f.Fuzz(func(t *testing.T, content []byte) {
		values, err := HTMLParser{}.Parse(content)
		if err != nil {
			return
		}
		_, _ = MarshalHTML(content, values)
	})
}

func FuzzQtLinguistParseMarshal(f *testing.F) {
	f.Add([]byte(qtLinguistSample))
	f.Add(generateLargeQtLinguist(3))
	f.Fuzz(func(t *testing.T, content []byte) {
		values, err := QtLinguistParser{}.Parse(content)
		if err != nil {
			return
		}
		_, _ = MarshalQtLinguist(content, values, "en", "fr_FR")
	})
}

// fuzzFormatRoundTrip fuzzes one format of roundTripFormats: a file that reads
// and takes translations must be written as a file that still reads. Seeds are
// the format's round-trip sample.
func fuzzFormatRoundTrip(f *testing.F, name string) {
	f.Helper()
	var format roundTripFormat
	for _, candidate := range roundTripFormats() {
		if candidate.name == name {
			format = candidate
		}
	}
	if format.name == "" {
		f.Fatalf("no round-trip format %q", name)
	}
	f.Add(format.sample(&testing.T{}))
	f.Add([]byte{})
	f.Fuzz(func(t *testing.T, content []byte) {
		values, err := format.parse(content)
		if err != nil || len(values) == 0 {
			return
		}
		translated := make(map[string]string, len(values))
		for key, value := range values {
			translated[key] = format.translation(key, value)
		}
		out, err := format.marshal(content, translated)
		if err != nil {
			return
		}
		if _, err := format.parse(out); err != nil {
			t.Fatalf("written file does not read: %v\ninput: %q\noutput: %q", err, content, out)
		}
	})
}

func FuzzYAMLRoundTrip(f *testing.F)           { fuzzFormatRoundTrip(f, "yaml") }
func FuzzXLIFFRoundTrip(f *testing.F)          { fuzzFormatRoundTrip(f, "xliff 1.2") }
func FuzzPORoundTrip(f *testing.F)             { fuzzFormatRoundTrip(f, "gettext po") }
func FuzzAppleStringsRoundTrip(f *testing.F)   { fuzzFormatRoundTrip(f, "apple strings") }
func FuzzXCStringsRoundTrip(f *testing.F)      { fuzzFormatRoundTrip(f, "xcstrings") }
func FuzzARBRoundTrip(f *testing.F)            { fuzzFormatRoundTrip(f, "arb") }
func FuzzCSVRoundTrip(f *testing.F)            { fuzzFormatRoundTrip(f, "csv") }
func FuzzTOMLRoundTrip(f *testing.F)           { fuzzFormatRoundTrip(f, "toml") }
func FuzzINIRoundTrip(f *testing.F)            { fuzzFormatRoundTrip(f, "ini") }
func FuzzJavaPropertiesRoundTrip(f *testing.F) { fuzzFormatRoundTrip(f, "java properties") }
func FuzzPHPArrayRoundTrip(f *testing.F)       { fuzzFormatRoundTrip(f, "php array") }
func FuzzFluentRoundTrip(f *testing.F)         { fuzzFormatRoundTrip(f, "fluent") }
func FuzzAndroidXMLRoundTrip(f *testing.F)     { fuzzFormatRoundTrip(f, "android xml") }
func FuzzRESXRoundTrip(f *testing.F)           { fuzzFormatRoundTrip(f, "resx") }
func FuzzJSLocaleModuleRoundTrip(f *testing.F) { fuzzFormatRoundTrip(f, "js locale module") }
func FuzzSRTRoundTrip(f *testing.F)            { fuzzFormatRoundTrip(f, "srt") }
func FuzzWebVTTRoundTrip(f *testing.F)         { fuzzFormatRoundTrip(f, "webvtt") }
func FuzzSVGRoundTrip(f *testing.F)            { fuzzFormatRoundTrip(f, "svg") }
func FuzzMarkdownRoundTrip(f *testing.F)       { fuzzFormatRoundTrip(f, "markdown") }
func FuzzPlainTextRoundTrip(f *testing.F)      { fuzzFormatRoundTrip(f, "plain text") }
