package tmscatalog

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

// Smartling has no call that writes one string's translation. The documented
// way in is importing a translated file: Smartling matches its keys with the
// source file it holds. So each save builds a file with only the changed keys,
// since a key left at its source text would be imported as a translation.

// smartlingImportState puts an import in the first step after translation, so
// Smartling's own review still runs. Smartling publishes it when there is no such step.
const smartlingImportState = "POST_TRANSLATION"

const smartlingMaxSourceBytes = 64 << 20

// smartlingImportPaths gives each file type we can write a path that picks its
// parser. Smartling imports other types too, but we can't leave the unchanged
// strings out of those. Uploads spell "javaProperties", imports "java_properties".
var smartlingImportPaths = map[string]string{
	"json":           "strings.json",
	"yaml":           "strings.yaml",
	"javaproperties": "strings.properties",
	"arb":            "strings.arb",
	"ios":            "Localizable.strings",
	"android":        "res/values/strings.xml",
}

// TranslationWrite is one translation to save.
type TranslationWrite struct {
	StringID string
	Text     string
}

// TranslationWriteFailure is one translation the TMS did not take, and why.
type TranslationWriteFailure struct {
	StringID string
	Message  string
}

// TranslationWriter saves translations of one file and locale. It returns an
// error only when nothing was saved.
type TranslationWriter interface {
	SaveTranslations(ctx context.Context, projectID, fileID, locale string, writes []TranslationWrite) ([]TranslationWriteFailure, error)
}

// NewTranslationWriter returns the TranslationWriter for providerKind, or
// ErrUnsupported while the web app still writes to that TMS itself.
func NewTranslationWriter(providerKind string, credentials Credentials, httpClient HTTPDoer) (TranslationWriter, error) {
	if httpClient == nil || !strings.EqualFold(providerKind, "smartling") {
		return nil, ErrUnsupported
	}
	return newSmartling(credentials, httpClient), nil
}

type smartlingStringKey struct {
	Hashcode   string  `json:"hashcode"`
	StringText *string `json:"stringText"`
	Keys       []struct {
		Key     string `json:"key"`
		FileURI string `json:"fileUri"`
	} `json:"keys"`
}

type smartlingImportResult struct {
	StringCount             int `json:"stringCount"`
	TranslationImportErrors []struct {
		StringHashcode string   `json:"stringHashcode"`
		Messages       []string `json:"messages"`
	} `json:"translationImportErrors"`
}

func (s *smartling) SaveTranslations(ctx context.Context, projectID, fileID, locale string, writes []TranslationWrite) ([]TranslationWriteFailure, error) {
	if len(writes) == 0 {
		return nil, nil
	}
	projectPath := "/projects/" + url.PathEscape(projectID)
	fileQuery := url.Values{"fileUri": {fileID}}

	var file smartlingFile
	if err := s.api.FileStatus(ctx, projectID, fileID, &file); err != nil {
		return nil, refusedBy("Smartling", err)
	}
	fileType := ""
	if file.FileType != nil {
		fileType = strings.ReplaceAll(strings.ToLower(strings.TrimSpace(*file.FileType)), "_", "")
	}
	path, ok := smartlingImportPaths[fileType]
	if !ok {
		return nil, &ProviderError{Status: http.StatusUnprocessableEntity, Message: fmt.Sprintf("Translations can't be saved to Smartling for %q files", fileType)}
	}
	source, err := s.sourceFile(ctx, projectID, fileID)
	if err != nil {
		return nil, err
	}
	entries, err := translationfileparser.NewDefaultStrategy().Parse(path, source)
	if err != nil {
		return nil, &ProviderError{Status: http.StatusUnprocessableEntity, Message: "The source file in Smartling could not be read"}
	}
	known, err := smartlingList[smartlingStringKey](ctx, s, smartlingStringsAPI+projectPath+"/source-strings", fileQuery, smartlingListPageLimit)
	if err != nil {
		return nil, err
	}

	values, sent, failures := smartlingImportValues(entries, known, fileID, writes)
	if len(values) == 0 {
		return failures, nil
	}
	content, err := smartlingImportFile(fileType, path, source, values, locale)
	if err != nil {
		var refused *ProviderError
		if errors.As(err, &refused) {
			return nil, err
		}
		return nil, &ProviderError{Status: http.StatusUnprocessableEntity, Message: "These translations could not be written in the file's format"}
	}
	result, err := s.importTranslations(ctx, projectPath, locale, fileID, fileType, path, content)
	if err != nil {
		return nil, err
	}
	for _, failed := range result.TranslationImportErrors {
		message := strings.Join(failed.Messages, " ")
		if message == "" {
			message = "Smartling reported a problem with this translation"
		}
		failures = append(failures, TranslationWriteFailure{StringID: failed.StringHashcode, Message: message})
	}
	if result.StringCount > 0 || len(result.TranslationImportErrors) > 0 {
		return failures, nil
	}
	// Smartling imports nothing when it matches no key, but also when it already
	// has these translations.
	missing, err := s.missingTranslations(ctx, projectPath, locale, fileID, sent)
	return append(failures, missing...), err
}

// smartlingImportValues finds each write's keys in the source file. Smartling
// spells keys by the file's own directives, so a string is found by its key when
// both spell it alike, or else by its source text when no other string shares it.
func smartlingImportValues(entries map[string]string, known []smartlingStringKey, fileID string, writes []TranslationWrite) (map[string]string, []TranslationWrite, []TranslationWriteFailure) {
	byHashcode := make(map[string]smartlingStringKey, len(known))
	sharedText := make(map[string]int, len(known))
	for _, str := range known {
		byHashcode[str.Hashcode] = str
		if str.StringText != nil {
			sharedText[*str.StringText]++
		}
	}
	values := map[string]string{}
	var sent []TranslationWrite
	var failures []TranslationWriteFailure
	for _, write := range writes {
		str, ok := byHashcode[write.StringID]
		if !ok || str.StringText == nil {
			failures = append(failures, TranslationWriteFailure{write.StringID, "Smartling no longer has this string in the file"})
			continue
		}
		var matched []string
		for key, text := range entries {
			// One hashcode for the text means every key with it is this string.
			if str.hasKey(key, fileID) || (text == *str.StringText && sharedText[text] == 1) {
				matched = append(matched, key)
			}
		}
		if len(matched) == 0 {
			failures = append(failures, TranslationWriteFailure{write.StringID, "The string's key could not be found in the source file"})
			continue
		}
		for _, key := range matched {
			values[key] = write.Text
		}
		sent = append(sent, write)
	}
	return values, sent, failures
}

func (str smartlingStringKey) hasKey(key, fileID string) bool {
	for _, own := range str.Keys {
		if own.FileURI != "" && own.FileURI != fileID {
			continue
		}
		if strings.ReplaceAll(strings.Trim(own.Key, "/"), "/", ".") == key {
			return true
		}
	}
	return false
}

// smartlingImportFile writes a file of fileType that holds only values.
func smartlingImportFile(fileType, path string, source []byte, values map[string]string, locale string) ([]byte, error) {
	switch fileType {
	case "javaproperties":
		return translationfileparser.MarshalJavaProperties(nil, values)
	case "arb":
		return translationfileparser.MarshalARB([]byte("{}"), source, values, locale)
	case "ios":
		var template strings.Builder
		for key := range values {
			// The parser unescapes a key as Go does for these characters.
			fmt.Fprintf(&template, "\"%s\" = \"\";\n", strings.NewReplacer(`\`, `\\`, `"`, `\"`, "\n", `\n`).Replace(key))
		}
		return smartlingChecked(path, values)(translationfileparser.MarshalAppleStrings([]byte(template.String()), values))
	case "android":
		var template strings.Builder
		template.WriteString("<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n")
		for key := range values {
			fmt.Fprintf(&template, "    <string name=\"%s\">x</string>\n", strings.NewReplacer("&", "&amp;", `"`, "&quot;", "<", "&lt;").Replace(key))
		}
		template.WriteString("</resources>\n")
		if err := androidPlainStrings(source, values); err != nil {
			return nil, err
		}
		return smartlingChecked(path, values)(translationfileparser.MarshalAndroidXMLResources([]byte(template.String()), values))
	default:
		content, unmatched, err := translationfileparser.MarshalTargetFromSourceWithOptions(path, source, values, "", locale, translationfileparser.TargetFromSourceOptions{SkipUntranslated: true})
		if err == nil && unmatched > 0 {
			err = errors.New("a key is not in the source file")
		}
		return content, err
	}
}

// androidPlainStrings refuses plurals and string arrays: importing one item
// would need the whole element.
func androidPlainStrings(source []byte, values map[string]string) error {
	for key := range values {
		if !bytes.Contains(source, []byte(`<string name="`+key+`"`)) {
			return &ProviderError{Status: http.StatusUnprocessableEntity, Message: "Plurals and string arrays in Android files can't be saved to Smartling"}
		}
	}
	return nil
}

// smartlingChecked reads a built file back, so a key our template spelled
// wrongly is an error here and not a silent miss in Smartling.
func smartlingChecked(path string, values map[string]string) func([]byte, error) ([]byte, error) {
	return func(content []byte, err error) ([]byte, error) {
		if err != nil {
			return nil, err
		}
		written, err := translationfileparser.NewDefaultStrategy().Parse(path, content)
		if err != nil {
			return nil, err
		}
		for key := range values {
			if _, ok := written[key]; !ok {
				return nil, errors.New("a key can't be written in this file type")
			}
		}
		return content, nil
	}
}

func (s *smartling) sourceFile(ctx context.Context, projectID, fileURI string) ([]byte, error) {
	res, err := s.api.SourceFile(ctx, projectID, fileURI)
	if err != nil {
		return nil, refusedBy("Smartling", err)
	}
	defer func() { _ = res.Body.Close() }()
	source, err := io.ReadAll(io.LimitReader(res.Body, smartlingMaxSourceBytes+1))
	if err != nil {
		return nil, err
	}
	if len(source) > smartlingMaxSourceBytes {
		return nil, &ProviderError{Status: http.StatusRequestEntityTooLarge, Message: "The Smartling source file is too large"}
	}
	return source, nil
}

func (s *smartling) importTranslations(ctx context.Context, projectPath, locale, fileID, fileType, path string, content []byte) (smartlingImportResult, error) {
	var result smartlingImportResult
	if fileType == "javaproperties" {
		fileType = "java_properties"
	}
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	for _, field := range [][2]string{
		{"fileUri", fileID},
		{"fileType", fileType},
		{"translationState", smartlingImportState},
		{"overwrite", strconv.FormatBool(true)},
	} {
		if err := form.WriteField(field[0], field[1]); err != nil {
			return result, err
		}
	}
	part, err := form.CreateFormFile("file", path[strings.LastIndex(path, "/")+1:])
	if err != nil {
		return result, err
	}
	if _, err := part.Write(content); err != nil {
		return result, err
	}
	if err := form.Close(); err != nil {
		return result, err
	}
	err = s.api.Data(ctx, tmsapi.Request{
		Method:      http.MethodPost,
		Path:        smartlingFilesAPI + projectPath + "/locales/" + url.PathEscape(locale) + "/file/import",
		Body:        body.Bytes(),
		ContentType: form.FormDataContentType(),
	}, &result)
	return result, refusedBy("Smartling", err)
}

// missingTranslations are the writes Smartling does not hold with that text.
func (s *smartling) missingTranslations(ctx context.Context, projectPath, locale, fileID string, writes []TranslationWrite) ([]TranslationWriteFailure, error) {
	type item struct {
		Hashcode     string `json:"hashcode"`
		Translation  string `json:"translation"`
		Translations []struct {
			Translation string `json:"translation"`
		} `json:"translations"`
	}
	items, err := smartlingList[item](ctx, s, smartlingStringsAPI+projectPath+"/translations", url.Values{
		"fileUri": {fileID}, "targetLocaleId": {locale}, "retrievalType": {"pending"},
	}, smartlingListPageLimit)
	if err != nil {
		return nil, err
	}
	held := map[string]bool{}
	for _, item := range items {
		held[item.Hashcode+"\x00"+item.Translation] = true
		for _, translation := range item.Translations {
			held[item.Hashcode+"\x00"+translation.Translation] = true
		}
	}
	var failures []TranslationWriteFailure
	for _, write := range writes {
		if !held[write.StringID+"\x00"+write.Text] {
			failures = append(failures, TranslationWriteFailure{write.StringID, "Smartling did not import this translation. JSON and XML files need source_key_paths set in Smartling."})
		}
	}
	return failures, nil
}
