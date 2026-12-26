package main

import (
	"regexp"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentedit"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
)

var (
	unsafeFilenameChars = regexp.MustCompile(`[^a-zA-Z0-9._-]`)
	// reservedFilenameChars are the characters a file name cannot have on some systems.
	reservedFilenameChars = regexp.MustCompile(`[\x00-\x1f\x7f/\\:*?"<>|]`)
)

// sanitizeFilename ports sanitizeSandboxFilename: the name the web app gave the file in the
// sandbox.
func sanitizeFilename(filename string) string {
	return unsafeFilenameChars.ReplaceAllString(filename, "_")
}

// outputFilename ports getOutputFilename: `messages.json` becomes `messages-fr-FR.json`. Accents,
// spaces and other scripts stay, because people see this name.
func outputFilename(sourceFilename, targetLocale string) string {
	name := reservedFilenameChars.ReplaceAllString(sourceFilename, "_")
	dot := strings.LastIndex(name, ".")
	if dot == -1 {
		return name + "-" + targetLocale
	}
	return name[:dot] + "-" + targetLocale + name[dot:]
}

// fileExtension ports fileExtension: the lower-case extension with its dot, or "".
func fileExtension(filename string) string {
	dot := strings.LastIndex(filename, ".")
	if dot == -1 || dot == len(filename)-1 {
		return ""
	}
	return strings.ToLower(filename[dot:])
}

// renderLocale writes a locale's file from the source file and every string's final text, as
// `hl run` did with each string prefilled from the pipeline. A key segmented into SRX spans is
// joined back first, and a segment joining paragraphs is cut back into them. It returns how many values matched no key of the file.
func renderLocale(sourceFilename string, source []byte, sourceLocale, targetLocale string, rows []renderRow) ([]byte, int, error) {
	values := make(map[string]string, len(rows))
	spans := map[string]string{}
	approved := []string{}
	bilingual := translationfileparser.IsBilingualDocumentPath(sourceFilename)
	for _, row := range rows {
		if bilingual && row.Held {
			// The file has a place for an untranslated segment: the source text would pass for
			// a translation.
			continue
		}
		if row.Approved {
			approved = append(approved, row.Key)
		}
		values[row.Key] = row.Value
		if _, _, ok := srx.SplitSpanKey(row.Key); ok {
			spans[row.Key] = row.SourceText
		}
	}
	values = segmentedit.ExpandValues(values, spans)
	return translationfileparser.MarshalTargetFromSourceWithOptions(
		sanitizeFilename(sourceFilename), source, values, sourceLocale, targetLocale,
		translationfileparser.TargetFromSourceOptions{ApprovedKeys: approved},
	)
}

// formatDetection is what the job knows about its file's format, for failure messages.
type formatDetection struct {
	FileFormat            string
	SourceExtension       string
	SandboxInputExtension string
}

func detectionFor(fileFormat, sourceFilename string) formatDetection {
	return formatDetection{
		FileFormat:            fileFormat,
		SourceExtension:       fileExtension(sourceFilename),
		SandboxInputExtension: fileExtension(sanitizeFilename(sourceFilename)),
	}
}

// Messages people see when a job could not finish, as file-translation-job.ts words them.
const (
	genericFailureReason = "the translation failed before it could finish. This is usually temporary."
	// Prefixes of the web app's FileTranslationWorkflowError messages.
	localeTranslationFailedMessage = "translation failed for locales"
	outputAssemblyFailedMessage    = "translation output assembly failed"
	// codeFinishFailed is a job whose finish failed on every delivery.
	codeFinishFailed = "finish_failed"
	// projectWriteBackFailedMessage is the project-matched-key rule's message.
	projectWriteBackFailedMessage = "None of the translations matched a string in this file, so nothing was saved to the project. Check the file's Import filters, then run the job again."
)

// causeReason is the reason people read: the cause's own, or fallback when it has none.
func causeReason(cause, fallback string) string {
	if message := joblifecycle.CauseMessage(cause); message != "" {
		return message
	}
	return fallback
}

// failureReason ports userFacingFailureReason for the errors finish raises.
func failureReason(err *joblifecycle.WorkflowError, detection formatDetection) string {
	if err == nil {
		return genericFailureReason
	}
	if err.Code == joblifecycle.CodeExcelTargetColumnMissing {
		return err.Message
	}
	if strings.Contains(err.Message, "translation failed") || strings.Contains(err.Message, "failed to extract entries") {
		return translationFailureReason(detection)
	}
	return genericFailureReason
}

// translationFailureReason ports userFacingTranslationFailureReason for a message with no CLI
// failure kind, which is all finish raises.
func translationFailureReason(detection formatDetection) string {
	supported := supportedFormat(detection)
	label := formatLabel(detection)
	if supported != "" && label != "" {
		return "translating the " + label + " file failed. This is usually temporary — try again."
	}
	if label != "" {
		return "the detected file format (" + label + ") may not be supported, or the content didn't match what the translator expected."
	}
	return "the file format may not be supported, or the content didn't match what the translator expected."
}

// formatLabel ports formatDetectionLabel.
func formatLabel(detection formatDetection) string {
	if format := strings.TrimSpace(detection.FileFormat); format != "" {
		return format
	}
	extension := strings.TrimSpace(detection.SandboxInputExtension)
	if extension == "" {
		extension = strings.TrimSpace(detection.SourceExtension)
	}
	return strings.TrimPrefix(extension, ".")
}

// supportedFormat ports resolveSupportedFormat.
func supportedFormat(detection formatDetection) string {
	if format := strings.TrimSpace(detection.FileFormat); format != "" && nativejob.ValidFileFormat(format) {
		return format
	}
	extension := strings.TrimSpace(detection.SandboxInputExtension)
	if extension == "" {
		extension = strings.TrimSpace(detection.SourceExtension)
	}
	if extension == "" {
		return ""
	}
	if !strings.HasPrefix(extension, ".") {
		extension = "." + extension
	}
	format, _ := nativejob.FileFormatOf("file" + extension)
	return format
}

// leftoverDetails ports leftoverFileTranslationDetails: why a completed job left locales out.
func leftoverDetails(err *joblifecycle.WorkflowError, detection formatDetection) (message, code string) {
	if err == nil {
		return joblifecycle.LeftoverLocalesMessage, joblifecycle.CodeLeftoverLocales
	}
	return failureReason(err, detection), joblifecycle.ErrorKind(err)
}
