package main

import (
	"path"
	"regexp"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
)

// This file ports the browse rules in the web app's src/lib/google-drive/file-classification.ts
// and translation-filename.ts, which the Drive import still uses. Keep both sides in step.

const (
	googleDriveMaxFileBytes   = 100 << 20
	googleDriveMaxFolderDepth = 10

	googleDriveStatusFolder    = "folder"
	googleDriveStatusSupported = "supported"
	googleDriveStatusSkipped   = "skipped"
)

type googleDriveClassification struct {
	Status       string `json:"status"`
	IngestFormat string `json:"ingestFormat,omitempty"`
	Reason       string `json:"reason,omitempty"`
}

type googleDriveItem struct {
	name                   string
	mimeType               string
	size                   *int64
	folderDepth            int
	hideTranslationOutputs bool
}

var googleDriveUnsupportedApps = map[string]struct{}{
	"application/vnd.google-apps.script":  {},
	"application/vnd.google-apps.drawing": {},
	"application/vnd.google-apps.form":    {},
	"application/vnd.google-apps.site":    {},
}

var googleDriveExportFormats = map[string]string{
	"application/vnd.google-apps.document":     "docx",
	"application/vnd.google-apps.spreadsheet":  "xlsx",
	"application/vnd.google-apps.presentation": "pptx",
}

var googleDriveArchiveExtensions = map[string]struct{}{
	".zip": {}, ".rar": {}, ".7z": {}, ".tar": {}, ".gz": {}, ".bz2": {}, ".xz": {}, ".tgz": {},
}

func classifyGoogleDriveItem(item googleDriveItem) googleDriveClassification {
	skipped := func(reason string) googleDriveClassification {
		return googleDriveClassification{Status: googleDriveStatusSkipped, Reason: reason}
	}
	supported := func(format string) googleDriveClassification {
		return googleDriveClassification{Status: googleDriveStatusSupported, IngestFormat: format}
	}
	mimeType := trimDictionaryInput(item.mimeType)
	name := trimDictionaryInput(item.name)
	extension := googleDriveExtension(name)

	if mimeType == googleDriveFolderMIME {
		return googleDriveClassification{Status: googleDriveStatusFolder}
	}
	if item.hideTranslationOutputs && isNamedTranslationOutputFile(name) {
		return skipped("translation_output")
	}
	if item.folderDepth > googleDriveMaxFolderDepth {
		return skipped("folder_depth_exceeded")
	}
	if item.size != nil && *item.size > googleDriveMaxFileBytes {
		return skipped("file_too_large")
	}
	if _, ok := googleDriveUnsupportedApps[mimeType]; ok {
		return skipped("unsupported_google_app")
	}
	if mimeType == "application/vnd.google-apps.shortcut" {
		return skipped("unsupported_shortcut")
	}
	if _, ok := googleDriveArchiveExtensions[extension]; ok || mimeType == "application/zip" {
		return skipped("unsupported_archive")
	}
	mimeBase, _, _ := strings.Cut(mimeType, ";")
	if strings.ToLower(strings.TrimSpace(mimeBase)) == "text/plain" && extension == "" {
		return supported("txt")
	}
	if format, ok := googleDriveExportFormats[mimeType]; ok {
		return supported(format)
	}
	if format, ok := nativejob.FileFormatOf(name); ok {
		return supported(format)
	}
	return skipped("unsupported_extension")
}

// googleDriveExtension is Node's path.extname, lowercased: a leading dot does not start an extension.
func googleDriveExtension(name string) string {
	base := path.Base(name)
	if strings.LastIndex(base, ".") <= 0 || base == ".." {
		return ""
	}
	return strings.ToLower(path.Ext(base))
}

const (
	driveLocaleTagPattern = `([A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*)`
	driveSpacePattern     = `[\s\v\p{Z}\x{FEFF}]+`
)

var (
	driveTranslationPrefix = regexp.MustCompile(`^\[` + driveLocaleTagPattern + `\]` + driveSpacePattern + `.+$`)
	driveTranslationSuffix = regexp.MustCompile(`^.+?` + driveSpacePattern + `\[` + driveLocaleTagPattern + `\](?:\.[^.]+)?$`)
)

// isNamedTranslationOutputFile spots the names a Drive push gives a translation:
// "[fr] Report.docx", "Report [fr].docx" and "Report_fr.docx".
func isNamedTranslationOutputFile(name string) bool {
	name = trimDictionaryInput(name)
	for _, pattern := range []*regexp.Regexp{driveTranslationPrefix, driveTranslationSuffix} {
		if match := pattern.FindStringSubmatch(name); match != nil {
			if _, ok := parseDriveLocaleTag(match[1]); ok {
				return true
			}
		}
	}
	base := name
	if dot := strings.LastIndex(name, "."); dot > 0 {
		base = name[:dot]
	}
	underscore := strings.LastIndex(base, "_")
	return underscore > 0 && isDriveLocaleName(base[underscore+1:])
}

type driveLocaleTag struct {
	language  string
	hasScript bool
	hasRegion bool
}

// isDriveLocaleName is stricter than a well-formed tag, so that "Report_notes" is not read as a
// translation: the tag needs a script, a region or a language with a two-letter code.
func isDriveLocaleName(name string) bool {
	tag, ok := parseDriveLocaleTag(trimDictionaryInput(name))
	if !ok {
		return false
	}
	if tag.hasScript || tag.hasRegion {
		return true
	}
	if len(tag.language) == 2 {
		// These two canonicalize to three-letter codes (bho and fil).
		return tag.language != "bh" && tag.language != "tl"
	}
	_, short := driveShortLanguageAliases[tag.language]
	return short
}

var (
	driveLanguageSubtag  = regexp.MustCompile(`^(?:[a-z]{2,3}|[a-z]{5,8})$`)
	driveScriptSubtag    = regexp.MustCompile(`^[a-z]{4}$`)
	driveRegionSubtag    = regexp.MustCompile(`^(?:[a-z]{2}|[0-9]{3})$`)
	driveVariantSubtag   = regexp.MustCompile(`^(?:[a-z0-9]{5,8}|[0-9][a-z0-9]{3})$`)
	driveExtensionSubtag = regexp.MustCompile(`^[a-z0-9]{2,8}$`)
	drivePrivateSubtag   = regexp.MustCompile(`^[a-z0-9]{1,8}$`)
)

// parseDriveLocaleTag accepts what the browser's Intl.getCanonicalLocales accepts: any well-formed
// tag, known or not. language.Parse also rejects unknown subtags, which would show files the
// import treats as translations.
func parseDriveLocaleTag(raw string) (driveLocaleTag, bool) {
	subtags := strings.Split(strings.ToLower(strings.ReplaceAll(raw, "_", "-")), "-")
	if !driveLanguageSubtag.MatchString(subtags[0]) {
		return driveLocaleTag{}, false
	}
	tag := driveLocaleTag{language: subtags[0]}
	rest := subtags[1:]
	if len(rest) > 0 && driveScriptSubtag.MatchString(rest[0]) {
		tag.hasScript = true
		rest = rest[1:]
	}
	if len(rest) > 0 && driveRegionSubtag.MatchString(rest[0]) {
		tag.hasRegion = true
		rest = rest[1:]
	}
	seen := map[string]struct{}{}
	once := func(subtag string) bool {
		_, dup := seen[subtag]
		seen[subtag] = struct{}{}
		return !dup
	}
	for len(rest) > 0 && driveVariantSubtag.MatchString(rest[0]) {
		if !once(rest[0]) {
			return driveLocaleTag{}, false
		}
		rest = rest[1:]
	}
	for len(rest) > 0 {
		singleton, subtag := rest[0], driveExtensionSubtag
		if len(singleton) != 1 || !once(singleton) {
			return driveLocaleTag{}, false
		}
		if singleton == "x" {
			subtag = drivePrivateSubtag
		}
		rest = rest[1:]
		count := 0
		for len(rest) > 0 && subtag.MatchString(rest[0]) {
			rest = rest[1:]
			count++
		}
		if count == 0 {
			return driveLocaleTag{}, false
		}
	}
	return tag, true
}

// driveShortLanguageAliases are the three-letter codes that Intl canonicalizes to a two-letter
// language, or to a language with a script. The list comes from Intl itself (Node 26).
var driveShortLanguageAliases = func() map[string]struct{} {
	set := map[string]struct{}{}
	for _, code := range strings.Fields(`
	aar abk adp afr aka alb als amh ara arb arg arm asm ava ave aym ayr aze azj bak bam baq bel ben 
	bis bod bos bre bul bur cat ces cha che chi chu chv cls cmn cnr cor cos cre cwd cym cze dan deu 
	div drh drw dut dzo ekk ell eng epo esk est eus ewe fao fas fat fij fin fra fre fry fuc ful gaz 
	geo ger gla gle glg glv gre grn gug guj hat hau hbs heb her hin hmo hrv hun hye ibo ice ido iii 
	ike iku ile ina ind ipk isl ita jav jaw jpn kal kan kas kat kau kaz khk khm kik kin kir kmr knc 
	kng kom kon kor kpv kua kur lao lat lav lim lin lit ltz lub lug lvs mac mah mal mao mar may mkd 
	mlg mlt mol mon mri msa mya nau nav nbl nde ndo nep nld nno nob nor npi nya oci ojg oji ori orm 
	ory oss pan pbu per pes pli plt pol por prp prs pus que quz roh ron rum run rus sag san scc scr 
	sin slk slo slv sme smo sna snd som sot spa sqi src srd srp ssw sun swa swc swe swh tah tam tat 
	tel tgk tha tib tir tnf ton tsn tso tuk tur twi uig ukr urd uzb uzn ven vie vol wel wln wol xho 
	ydd yid yor zha zho zsm zul zyb
`) {
		set[code] = struct{}{}
	}
	return set
}()
