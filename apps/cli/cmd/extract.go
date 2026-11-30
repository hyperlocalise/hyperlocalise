package cmd

import (
	"bytes"
	"crypto/sha512"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
	"unsafe"

	"github.com/gobwas/glob"
	"github.com/spf13/cobra"
)

type extractOptions struct {
	flatten        bool
	ignorePatterns []string
	outFile        string
	prefixID       bool
}

type extractMessage struct {
	ID             string `json:"id"`
	DefaultMessage string `json:"defaultMessage"`
	Description    string `json:"description,omitempty"`

	sourceLine int
	sourcePath string
	sourcePos  int
}

type extractCatalogMessage struct {
	DefaultMessage string `json:"defaultMessage"`
	Description    string `json:"description,omitempty"`
}

type extractObjectProperty struct {
	key            string
	objectValueEnd int
	objectValueSet bool
	objectValue    int
	stringValue    string
	stringValueSet bool
}

func newExtractCmd() *cobra.Command {
	o := extractOptions{}

	cmd := &cobra.Command{
		Use:          "extract [path...]",
		Short:        "extract react-intl messages from TypeScript files",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, args []string) error {
			messages, err := runExtract(args, o, cmd.ErrOrStderr())
			if err != nil {
				return err
			}

			return writeExtractOutput(cmd, messages, o)
		},
	}

	cmd.Flags().BoolVar(&o.flatten, "flatten", false, "hoist ICU selectors so plural/select branches contain full sentences")
	cmd.Flags().StringArrayVar(&o.ignorePatterns, "ignore", nil, "glob pattern(s) to exclude from extraction")
	cmd.Flags().StringVar(&o.outFile, "out-file", "", "write extracted messages to a JSON file")
	cmd.Flags().BoolVar(&o.prefixID, "prefix-id", false, "prefix message ids with the normalized source filename")

	return cmd
}

func writeExtractOutput(cmd *cobra.Command, messages []extractMessage, options extractOptions) error {
	payload := buildExtractCatalog(messages)

	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetIndent("", "  ")
	enc.SetEscapeHTML(false)
	if err := enc.Encode(payload); err != nil {
		return fmt.Errorf("encode extract output: %w", err)
	}

	outFile := strings.TrimSpace(options.outFile)
	if options.outFile != "" {
		if outFile == "" {
			return fmt.Errorf("extract out-file cannot be empty")
		}
		if err := os.MkdirAll(filepath.Dir(outFile), 0o755); err != nil {
			return fmt.Errorf("create extract output directory: %w", err)
		}
		if err := os.WriteFile(outFile, buf.Bytes(), 0o644); err != nil {
			return fmt.Errorf("write extract output file %q: %w", outFile, err)
		}
		return nil
	}

	if _, err := cmd.OutOrStdout().Write(buf.Bytes()); err != nil {
		return fmt.Errorf("write extract output: %w", err)
	}

	return nil
}

func buildExtractCatalog(messages []extractMessage) map[string]extractCatalogMessage {
	catalog := make(map[string]extractCatalogMessage, len(messages))
	for _, message := range messages {
		catalog[message.ID] = extractCatalogMessage{
			DefaultMessage: message.DefaultMessage,
			Description:    message.Description,
		}
	}

	return catalog
}

func runExtract(paths []string, options extractOptions, errorOut io.Writer) ([]extractMessage, error) {
	if len(paths) == 0 {
		paths = []string{"."}
	}

	files, err := resolveExtractFiles(paths, options.ignorePatterns)
	if err != nil {
		return nil, err
	}
	if len(files) == 0 {
		return nil, fmt.Errorf("no .ts or .tsx files matched")
	}
	if errorOut == nil {
		errorOut = io.Discard
	}

	messages := make([]extractMessage, 0)
	for _, file := range files {
		content, err := os.ReadFile(file)
		if err != nil {
			return nil, fmt.Errorf("read %q: %w", file, err)
		}

		fileMessages, err := extractMessagesFromReactIntlSource(string(content), file)
		if err != nil {
			if _, writeErr := fmt.Fprintf(errorOut, "error: extract %q: %v\n", file, err); writeErr != nil {
				return nil, fmt.Errorf("write extract error for %q: %w", file, writeErr)
			}
			continue
		}
		if options.prefixID {
			prefix := normalizedExtractFilename(file)
			for i := range fileMessages {
				fileMessages[i].ID = prefix + "." + fileMessages[i].ID
			}
		}
		if options.flatten {
			if err := flattenExtractMessages(fileMessages); err != nil {
				if _, writeErr := fmt.Fprintf(errorOut, "error: flatten %q: %v\n", file, err); writeErr != nil {
					return nil, fmt.Errorf("write flatten error for %q: %w", file, writeErr)
				}
				continue
			}
		}

		messages = append(messages, fileMessages...)
	}

	slices.SortStableFunc(messages, func(a, b extractMessage) int {
		if a.sourcePath != b.sourcePath {
			return strings.Compare(a.sourcePath, b.sourcePath)
		}
		return a.sourcePos - b.sourcePos
	})

	return messages, nil
}

func resolveExtractFiles(paths, ignorePatterns []string) ([]string, error) {
	ignores, err := compileExtractGlobPatterns(ignorePatterns)
	if err != nil {
		return nil, err
	}

	seen := make(map[string]struct{})
	files := make([]string, 0)

	for _, rawPath := range paths {
		path := strings.TrimSpace(rawPath)
		if path == "" {
			return nil, fmt.Errorf("extract path cannot be empty")
		}

		matches, err := expandExtractPath(path)
		if err != nil {
			return nil, err
		}
		for _, match := range matches {
			if err := appendExtractFiles(&files, seen, match, ignores); err != nil {
				return nil, err
			}
		}
	}

	slices.Sort(files)

	return files, nil
}

func expandExtractPath(path string) ([]string, error) {
	if !hasGlobMeta(path) {
		return []string{path}, nil
	}

	pattern, err := compileExtractGlobPattern(path)
	if err != nil {
		return nil, fmt.Errorf("expand glob %q: %w", path, err)
	}
	root := extractGlobWalkRoot(pattern.raw)
	matches := make([]string, 0)
	err = filepath.WalkDir(root, func(current string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() && current != root && shouldSkipExtractDir(entry.Name()) {
			return filepath.SkipDir
		}
		if pattern.matchesPath(current, false) {
			matches = append(matches, current)
		}

		return nil
	})
	if err != nil {
		if os.IsNotExist(err) {
			return nil, fmt.Errorf("glob %q matched no files", path)
		}
		return nil, fmt.Errorf("expand glob %q: %w", path, err)
	}
	if len(matches) == 0 {
		return nil, fmt.Errorf("glob %q matched no files", path)
	}

	return matches, nil
}

func appendExtractFiles(files *[]string, seen map[string]struct{}, path string, ignores []extractGlobPattern) error {
	info, err := os.Stat(path)
	if err != nil {
		return fmt.Errorf("stat %q: %w", path, err)
	}
	if !info.IsDir() {
		appendExtractFile(files, seen, path, ignores)
		return nil
	}

	return filepath.WalkDir(path, func(current string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			if current != path && shouldSkipExtractDir(entry.Name()) {
				return filepath.SkipDir
			}
			return nil
		}

		appendExtractFile(files, seen, current, ignores)

		return nil
	})
}

func appendExtractFile(files *[]string, seen map[string]struct{}, path string, ignores []extractGlobPattern) {
	if !isExtractSourceFile(path) {
		return
	}
	if matchesExtractGlobPatterns(ignores, path, true) {
		return
	}

	clean := filepath.Clean(path)
	if _, ok := seen[clean]; ok {
		return
	}

	seen[clean] = struct{}{}
	*files = append(*files, clean)
}

func isExtractSourceFile(path string) bool {
	ext := filepath.Ext(path)
	if !strings.EqualFold(ext, ".ts") && !strings.EqualFold(ext, ".tsx") {
		return false
	}

	if len(path) >= 5 && strings.EqualFold(path[len(path)-5:], ".d.ts") {
		return false
	}

	return true
}

func shouldSkipExtractDir(name string) bool {
	switch name {
	case ".git", ".next", "build", "coverage", "dist", "node_modules":
		return true
	default:
		return false
	}
}

func hasGlobMeta(path string) bool {
	return strings.ContainsAny(path, "*?[{")
}

type extractGlobPattern struct {
	raw      string
	matchers []*glob.Pattern
}

func compileExtractGlobPatterns(patterns []string) ([]extractGlobPattern, error) {
	out := make([]extractGlobPattern, 0, len(patterns))
	for _, raw := range patterns {
		pattern, err := compileExtractGlobPattern(raw)
		if err != nil {
			return nil, fmt.Errorf("compile ignore glob %q: %w", raw, err)
		}
		out = append(out, pattern)
	}

	return out, nil
}

func compileExtractGlobPattern(raw string) (extractGlobPattern, error) {
	pattern := normalizeExtractGlobPattern(raw)
	if pattern == "" {
		return extractGlobPattern{}, fmt.Errorf("pattern cannot be empty")
	}

	alternates := extractGlobAlternates(pattern)
	matchers := make([]*glob.Pattern, 0, len(alternates))
	for _, alternate := range alternates {
		matcher, err := glob.Compile(alternate, '/')
		if err != nil {
			return extractGlobPattern{}, err
		}
		matchers = append(matchers, matcher)
	}

	return extractGlobPattern{raw: pattern, matchers: matchers}, nil
}

func normalizeExtractGlobPattern(pattern string) string {
	normalized := filepath.ToSlash(strings.TrimSpace(pattern))
	for strings.HasPrefix(normalized, "./") {
		normalized = strings.TrimPrefix(normalized, "./")
	}

	return normalized
}

func extractGlobAlternates(pattern string) []string {
	seen := map[string]struct{}{pattern: {}}
	alternates := []string{pattern}
	for i := 0; i < len(alternates); i++ {
		current := alternates[i]
		for searchStart := 0; searchStart <= len(current); {
			index := strings.Index(current[searchStart:], "**/")
			if index < 0 {
				break
			}
			index += searchStart
			alternate := current[:index] + current[index+3:]
			if _, ok := seen[alternate]; !ok && alternate != "" {
				seen[alternate] = struct{}{}
				alternates = append(alternates, alternate)
			}
			searchStart = index + 3
		}
	}

	return alternates
}

func extractGlobWalkRoot(pattern string) string {
	parts := strings.Split(pattern, "/")
	rootParts := make([]string, 0, len(parts))
	for _, part := range parts {
		if hasGlobMeta(part) {
			break
		}
		rootParts = append(rootParts, part)
	}
	if len(rootParts) == 0 {
		if filepath.IsAbs(pattern) {
			return string(filepath.Separator)
		}
		return "."
	}
	root := filepath.FromSlash(strings.Join(rootParts, "/"))
	if root == "" {
		return string(filepath.Separator)
	}

	return root
}

func matchesExtractGlobPatterns(patterns []extractGlobPattern, path string, includeBase bool) bool {
	if len(patterns) == 0 {
		return false
	}
	candidates := extractGlobMatchCandidates(path, includeBase)
	for _, pattern := range patterns {
		if pattern.matchesCandidates(candidates) {
			return true
		}
	}

	return false
}

func (p extractGlobPattern) matchesCandidates(candidates []string) bool {
	for _, candidate := range candidates {
		for _, matcher := range p.matchers {
			if matcher.Match(candidate) {
				return true
			}
		}
	}

	return false
}

func (p extractGlobPattern) matchesPath(path string, includeBase bool) bool {
	return p.matchesCandidates(extractGlobMatchCandidates(path, includeBase))
}

func extractGlobMatchCandidates(path string, includeBase bool) []string {
	clean := filepath.ToSlash(filepath.Clean(path))
	candidates := make([]string, 0, 4)
	candidates = append(candidates, clean)
	if rel, err := filepath.Rel(".", path); err == nil {
		relClean := filepath.ToSlash(filepath.Clean(rel))
		if relClean != clean {
			candidates = append(candidates, relClean)
		}
	}
	if strings.HasPrefix(clean, "./") {
		candidates = append(candidates, clean[2:])
	}
	if includeBase {
		base := filepath.Base(path)
		if base != clean {
			candidates = append(candidates, base)
		}
	}

	return candidates
}

func extractMessagesFromReactIntlSource(src, file string) ([]extractMessage, error) {
	if !strings.Contains(src, "Message") && !strings.Contains(src, "$t") {
		return nil, nil
	}

	messages, err := extractReactIntlCallMessages(src, file)
	if err != nil {
		return nil, err
	}

	jsxMessages, err := extractReactIntlJSXMessages(src, file)
	if err != nil {
		return nil, err
	}
	messages = append(messages, jsxMessages...)

	slices.SortStableFunc(messages, func(a, b extractMessage) int {
		return a.sourcePos - b.sourcePos
	})

	currentLine := 1
	currentPos := 0
	for i := range messages {
		if pos := messages[i].sourcePos; pos > currentPos {
			if pos > len(src) {
				pos = len(src)
			}
			currentLine += strings.Count(src[currentPos:pos], "\n")
			currentPos = pos
		}
		messages[i].sourceLine = currentLine
	}

	return messages, nil
}

func extractReactIntlCallMessages(src, file string) ([]extractMessage, error) {
	return extractReactIntlCallMessagesRange(src, file, 0, len(src))
}

func extractReactIntlCallMessagesRange(src, file string, start, end int) ([]extractMessage, error) {
	if start < 0 {
		start = 0
	}
	if end > len(src) {
		end = len(src)
	}

	messages := make([]extractMessage, 0)
	for i := start; i < end; {
		pos := strings.IndexAny(src[i:end], "\"'`/df$")
		if pos < 0 {
			break
		}
		i += pos

		if src[i] == '`' {
			next, expressions, ok := scanTemplateLiteral(src, i)
			if !ok {
				return nil, fmt.Errorf("unterminated template literal at line %d", sourceLine(src, i))
			}
			for _, expression := range expressions {
				extracted, err := extractReactIntlCallMessagesRange(src, file, expression.start, expression.end)
				if err != nil {
					return nil, err
				}
				messages = append(messages, extracted...)
			}
			if next > end {
				break
			}
			i = next
			continue
		}
		if next, ok := skipIgnoredToken(src, i); ok {
			if next > end {
				break
			}
			i = next
			continue
		}
		if !isIdentifierStart(src[i]) {
			i++
			continue
		}

		// IndexAny can land on 'd'/'f'/'$' inside a longer identifier
		// (myformatMessage, _defineMessage, a$t). Only treat a token as a
		// call name when it starts at an identifier boundary.
		if !startsAtIdentifierBoundary(src, i) {
			for i < end && isIdentifierPart(src[i]) {
				i++
			}
			continue
		}

		name, next := readIdentifier(src, i)
		if next > end || !isReactIntlCallName(name) {
			i = next
			continue
		}

		callOpen := findCallOpenAfterIdentifier(src, next)
		if callOpen < 0 || callOpen >= end {
			i = next
			continue
		}

		objectStart := firstObjectArgument(src, callOpen)
		if objectStart < 0 || objectStart >= end {
			i = callOpen + 1
			continue
		}

		objectEnd, ok := findMatchingDelimiter(src, objectStart, '{', '}')
		if !ok {
			return nil, fmt.Errorf("unterminated message descriptor at line %d", sourceLine(src, objectStart))
		}

		extracted, err := extractMessagesFromCallObject(src, file, name, objectStart, objectEnd)
		if err != nil {
			return nil, err
		}
		messages = append(messages, extracted...)
		i = objectEnd + 1
	}

	return messages, nil
}

func extractMessagesFromCallObject(src, file, name string, objectStart, objectEnd int) ([]extractMessage, error) {
	if name == "defineMessages" {
		return collectNestedMessageDescriptors(src, file, objectStart, objectEnd)
	}

	message, ok, err := extractMessageDescriptor(src, file, objectStart, objectEnd)
	if err != nil || !ok {
		return nil, err
	}

	return []extractMessage{message}, nil
}

func isReactIntlCallName(name string) bool {
	switch name {
	// $t is the react-intl v12 alias for formatMessage on IntlShape.
	case "defineMessage", "defineMessages", "formatMessage", "$t":
		return true
	default:
		return false
	}
}

func findCallOpenAfterIdentifier(src string, index int) int {
	i := index
	for i < len(src) {
		i = skipWhitespaceAndComments(src, i)
		if i >= len(src) {
			return -1
		}
		if src[i] == '!' {
			i++
			continue
		}
		if i+1 < len(src) && src[i] == '?' && src[i+1] == '.' {
			i += 2
			continue
		}
		if src[i] == '<' {
			typeEnd, ok := findTypeArgumentEnd(src, i)
			if !ok {
				return -1
			}
			i = typeEnd + 1
			continue
		}
		if src[i] == '(' {
			return i
		}

		return -1
	}

	return -1
}

func firstObjectArgument(src string, callOpen int) int {
	i := skipWhitespaceAndComments(src, callOpen+1)
	for i < len(src) && src[i] == '(' {
		i = skipWhitespaceAndComments(src, i+1)
	}
	if i < len(src) && src[i] == '{' {
		return i
	}

	return -1
}

func collectNestedMessageDescriptors(src, file string, objectStart, objectEnd int) ([]extractMessage, error) {
	properties, err := parseObjectProperties(src, objectStart, objectEnd)
	if err != nil {
		return nil, err
	}

	if message, ok := extractMessageDescriptorFromProperties(properties, file, objectStart); ok {
		return []extractMessage{message}, nil
	}

	messages := make([]extractMessage, 0)
	for _, property := range properties {
		if !property.objectValueSet {
			continue
		}

		nested, err := collectNestedMessageDescriptors(src, file, property.objectValue, property.objectValueEnd)
		if err != nil {
			return nil, err
		}
		messages = append(messages, nested...)
	}

	return messages, nil
}

func extractMessageDescriptor(src, file string, objectStart, objectEnd int) (extractMessage, bool, error) {
	properties, err := parseObjectProperties(src, objectStart, objectEnd)
	if err != nil {
		return extractMessage{}, false, err
	}

	msg, ok := extractMessageDescriptorFromProperties(properties, file, objectStart)
	return msg, ok, nil
}

func extractMessageDescriptorFromProperties(properties []extractObjectProperty, file string, objectStart int) (extractMessage, bool) {
	var id, defaultMessage, description string
	var hasID, hasDefaultMessage bool
	for _, property := range properties {
		if !property.stringValueSet {
			continue
		}
		switch property.key {
		case "id":
			id = property.stringValue
			hasID = true
		case "defaultMessage":
			defaultMessage = property.stringValue
			hasDefaultMessage = true
		case "description":
			description = property.stringValue
		}
	}

	if !hasDefaultMessage || strings.TrimSpace(defaultMessage) == "" {
		return extractMessage{}, false
	}
	if !hasID || strings.TrimSpace(id) == "" {
		id = generatedFormatJSMessageID(defaultMessage, description)
	}

	return extractMessage{
		ID:             id,
		DefaultMessage: defaultMessage,
		Description:    description,
		sourcePath:     file,
		sourcePos:      objectStart,
	}, true
}

func parseObjectProperties(src string, objectStart, objectEnd int) ([]extractObjectProperty, error) {
	properties := make([]extractObjectProperty, 0, 4)
	for i := objectStart + 1; i < objectEnd; {
		i = skipWhitespaceAndComments(src, i)
		if i >= objectEnd {
			break
		}
		if src[i] == ',' {
			i++
			continue
		}

		key, next, ok := readObjectPropertyKey(src, i)
		if !ok {
			i = skipValueExpression(src, i, objectEnd)
			continue
		}

		valueStart := skipWhitespaceAndComments(src, next)
		if valueStart >= objectEnd || src[valueStart] != ':' {
			i = skipValueExpression(src, valueStart, objectEnd)
			continue
		}

		valueStart = skipWhitespaceAndComments(src, valueStart+1)
		property, err := parseObjectPropertyValue(src, key, valueStart, objectEnd)
		if err != nil {
			return nil, err
		}
		properties = append(properties, property)
		i = skipValueExpression(src, valueStart, objectEnd)
	}

	return properties, nil
}

func parseObjectPropertyValue(src, key string, valueStart, objectEnd int) (extractObjectProperty, error) {
	property := extractObjectProperty{key: key}
	if valueStart >= objectEnd {
		return property, nil
	}

	if value, _, ok := parseStaticMessageExpression(src, valueStart, objectEnd); ok {
		property.stringValue = value
		property.stringValueSet = true
		return property, nil
	}

	if src[valueStart] != '{' {
		return property, nil
	}

	valueEnd, ok := findMatchingDelimiter(src, valueStart, '{', '}')
	if !ok {
		return extractObjectProperty{}, fmt.Errorf("unterminated object value at line %d", sourceLine(src, valueStart))
	}
	property.objectValue = valueStart
	property.objectValueEnd = valueEnd
	property.objectValueSet = true

	return property, nil
}

func readObjectPropertyKey(src string, index int) (string, int, bool) {
	if index >= len(src) {
		return "", index, false
	}
	if src[index] == '[' {
		end, ok := findMatchingDelimiter(src, index, '[', ']')
		return "", end + 1, ok
	}
	if isStringQuote(src[index]) {
		value, next, ok := parseStaticStringLiteral(src, index)
		return value, next, ok
	}
	if isDecimalDigit(src[index]) {
		value, next := readNumericPropertyKey(src, index)
		return value, next, true
	}
	if !isIdentifierStart(src[index]) {
		return "", index, false
	}

	value, next := readIdentifier(src, index)

	return value, next, true
}

func skipValueExpression(src string, index, end int) int {
	depth := 0
	for i := index; i < end; {
		if next, ok := skipIgnoredToken(src, i); ok {
			i = next
			continue
		}

		switch src[i] {
		case '{', '[', '(':
			depth++
		case '}', ']', ')':
			if depth > 0 {
				depth--
			}
		case ',':
			if depth == 0 {
				return i + 1
			}
		}
		i++
	}

	return end
}

func extractReactIntlJSXMessages(src, file string) ([]extractMessage, error) {
	return extractReactIntlJSXMessagesRange(src, file, 0, len(src))
}

func extractReactIntlJSXMessagesRange(src, file string, start, end int) ([]extractMessage, error) {
	if start < 0 {
		start = 0
	}
	if end > len(src) {
		end = len(src)
	}

	messages := make([]extractMessage, 0)
	for i := start; i < end; {
		pos := strings.IndexAny(src[i:end], "\"'`/<")
		if pos < 0 {
			break
		}
		i += pos

		if src[i] == '`' {
			next, expressions, ok := scanTemplateLiteral(src, i)
			if !ok {
				return nil, fmt.Errorf("unterminated template literal at line %d", sourceLine(src, i))
			}
			for _, expression := range expressions {
				extracted, err := extractReactIntlJSXMessagesRange(src, file, expression.start, expression.end)
				if err != nil {
					return nil, err
				}
				messages = append(messages, extracted...)
			}
			if next > end {
				break
			}
			i = next
			continue
		}
		if next, ok := skipIgnoredToken(src, i); ok {
			if next > end {
				break
			}
			i = next
			continue
		}
		if src[i] != '<' || i+1 >= end || src[i+1] == '/' {
			i++
			continue
		}

		name, nameEnd, ok := readJSXElementName(src, i+1)
		if !ok || nameEnd > end || !isReactIntlJSXName(name) {
			i++
			continue
		}
		// Typed JSX such as <FormattedMessage<{ who: string }> ... />.
		if typeStart := skipWhitespaceAndComments(src, nameEnd); typeStart < end && src[typeStart] == '<' {
			typeEnd, ok := findTypeArgumentEnd(src, typeStart)
			if !ok || typeEnd >= end {
				return nil, fmt.Errorf("unterminated JSX type arguments at line %d", sourceLine(src, i))
			}
			nameEnd = typeEnd + 1
		}

		tagEnd, ok := findJSXTagEnd(src, nameEnd)
		if !ok {
			return nil, fmt.Errorf("unterminated JSX tag at line %d", sourceLine(src, i))
		}

		attrs, err := parseJSXAttributes(src, nameEnd, tagEnd)
		if err != nil {
			return nil, err
		}
		defaultMessage := attrs["defaultMessage"]
		if defaultMessage == "" && !isSelfClosingJSXTag(src, tagEnd) {
			if child, ok := readStaticJSXTextChildren(src, tagEnd+1, name); ok {
				defaultMessage = child
			}
		}
		id := attrs["id"]
		if strings.TrimSpace(defaultMessage) == "" {
			i = tagEnd + 1
			continue
		}
		if strings.TrimSpace(id) == "" {
			id = generatedFormatJSMessageID(defaultMessage, attrs["description"])
		}
		messages = append(messages, extractMessage{
			ID:             id,
			DefaultMessage: defaultMessage,
			Description:    attrs["description"],
			sourcePath:     file,
			sourcePos:      i,
		})
		i = tagEnd + 1
	}

	return messages, nil
}

func generatedFormatJSMessageID(defaultMessage, description string) string {
	var sum [64]byte
	if description == "" {
		sum = sha512.Sum512(unsafe.Slice(unsafe.StringData(defaultMessage), len(defaultMessage)))
	} else {
		content := defaultMessage + "#" + description
		sum = sha512.Sum512(unsafe.Slice(unsafe.StringData(content), len(content)))
	}
	return base64.StdEncoding.EncodeToString(sum[:])[:6]
}

func isReactIntlJSXName(name string) bool {
	return name == "FormattedMessage" ||
		name == "FormattedHTMLMessage" ||
		strings.HasSuffix(name, ".FormattedMessage") ||
		strings.HasSuffix(name, ".FormattedHTMLMessage")
}

func readJSXElementName(src string, index int) (string, int, bool) {
	if index >= len(src) || !isJSXNameStart(src[index]) {
		return "", index, false
	}

	i := index + 1
	for i < len(src) && isJSXNamePart(src[i]) {
		i++
	}

	return src[index:i], i, true
}

func findJSXTagEnd(src string, index int) (int, bool) {
	braceDepth := 0
	for i := index; i < len(src); {
		if next, ok := skipJSXIgnoredToken(src, i); ok {
			i = next
			continue
		}

		switch src[i] {
		case '{':
			braceDepth++
		case '}':
			if braceDepth > 0 {
				braceDepth--
			}
		case '>':
			if braceDepth == 0 {
				return i, true
			}
		}
		i++
	}

	return 0, false
}

func parseJSXAttributes(src string, index, tagEnd int) (map[string]string, error) {
	var attrs map[string]string
	for i := index; i < tagEnd; {
		i = skipWhitespaceAndComments(src, i)
		if i >= tagEnd || src[i] == '/' {
			break
		}

		name, next, ok := readJSXAttributeName(src, i)
		if !ok {
			i++
			continue
		}

		valueStart := skipWhitespaceAndComments(src, next)
		if valueStart >= tagEnd || src[valueStart] != '=' {
			i = valueStart
			continue
		}

		capture := isReactIntlMessageAttribute(name)
		value, valueEnd, ok, err := parseJSXAttributeValue(src, skipWhitespaceAndComments(src, valueStart+1), tagEnd, capture)
		if err != nil {
			return nil, err
		}
		if ok && capture {
			if attrs == nil {
				// BOLT OPTIMIZATION: Lazy-allocate map only when a React Intl attribute is matched.
				attrs = make(map[string]string, 3)
			}
			attrs[name] = value
		}
		i = valueEnd
	}

	return attrs, nil
}

func readJSXAttributeName(src string, index int) (string, int, bool) {
	if index >= len(src) || !isJSXNameStart(src[index]) {
		return "", index, false
	}

	i := index + 1
	for i < len(src) && isJSXAttributeNamePart(src[i]) {
		i++
	}

	return src[index:i], i, true
}

func parseJSXAttributeValue(src string, index, tagEnd int, capture bool) (string, int, bool, error) {
	if index >= tagEnd {
		return "", index, false, nil
	}

	switch src[index] {
	case '\'', '"':
		end := skipQuotedJSXAttribute(src, index)
		if end > tagEnd {
			return "", index, false, fmt.Errorf("unterminated JSX attribute at line %d", sourceLine(src, index))
		}
		if !capture {
			return "", end, false, nil
		}
		raw := src[index+1 : end-1]
		if strings.IndexByte(raw, '&') >= 0 {
			return html.UnescapeString(raw), end, true, nil
		}
		return strings.Clone(raw), end, true, nil
	case '{':
		end, ok := findMatchingDelimiter(src, index, '{', '}')
		if !ok || end > tagEnd {
			return "", index, false, fmt.Errorf("unterminated JSX expression at line %d", sourceLine(src, index))
		}
		if !capture {
			return "", end + 1, false, nil
		}
		value, ok := parseStaticJSXExpression(src[index+1 : end])
		return value, end + 1, ok, nil
	default:
		return "", index + 1, false, nil
	}
}

func isReactIntlMessageAttribute(name string) bool {
	switch name {
	case "description", "defaultMessage", "id":
		return true
	default:
		return false
	}
}

func parseStaticJSXExpression(expr string) (string, bool) {
	value, next, ok := parseStaticMessageExpression(expr, 0, len(expr))
	if !ok || strings.TrimSpace(expr[next:]) != "" {
		return "", false
	}

	return value, true
}

func parseStaticMessageExpression(src string, index, end int) (string, int, bool) {
	i := skipWhitespaceAndComments(src, index)
	if i >= end {
		return "", index, false
	}
	if src[i] == '(' {
		closeParen, ok := findMatchingDelimiter(src, i, '(', ')')
		if !ok || closeParen > end {
			return "", index, false
		}
		value, _, ok := parseStaticMessageExpression(src, i+1, closeParen)
		if !ok {
			return "", index, false
		}

		return continueStaticStringConcat(src, closeParen+1, end, value)
	}
	if src[i] == '[' {
		value, next, ok := parseStaticStringArray(src, i, end)
		if !ok {
			return "", index, false
		}

		return continueStaticStringConcat(src, next, end, value)
	}

	return parseStaticStringConcat(src, i, end)
}

func continueStaticStringConcat(src string, index, end int, prefix string) (string, int, bool) {
	i := skipTSConstAssertion(src, index, end)
	i = skipWhitespaceAndComments(src, i)
	if i >= end || src[i] != '+' {
		return prefix, i, true
	}

	rest, next, ok := parseStaticStringConcat(src, i+1, end)
	if !ok {
		return "", index, false
	}

	return prefix + rest, next, true
}

func parseStaticStringConcat(src string, index, end int) (string, int, bool) {
	var b strings.Builder
	i := index
	needPart := true
	for i < end {
		i = skipWhitespaceAndComments(src, i)
		if !needPart {
			if i < end && src[i] == '+' {
				i++
				needPart = true
				continue
			}

			return b.String(), i, true
		}
		if i >= end || !isStringQuote(src[i]) {
			return "", index, false
		}
		value, next, ok := parseStaticStringLiteral(src, i)
		if !ok {
			return "", index, false
		}
		b.WriteString(value)
		i = skipTSConstAssertion(src, next, end)
		needPart = false
	}
	if needPart {
		return "", index, false
	}

	return b.String(), i, true
}

func parseStaticStringArray(src string, index, end int) (string, int, bool) {
	closeBracket, ok := findMatchingDelimiter(src, index, '[', ']')
	if !ok || closeBracket > end {
		return "", index, false
	}

	var b strings.Builder
	saw := false
	for i := index + 1; i < closeBracket; {
		i = skipWhitespaceAndComments(src, i)
		if i >= closeBracket {
			break
		}
		if src[i] == ',' {
			i++
			continue
		}
		value, next, ok := parseStaticMessageExpression(src, i, closeBracket)
		if !ok {
			return "", index, false
		}
		b.WriteString(value)
		saw = true
		i = skipValueExpression(src, next, closeBracket)
	}
	if !saw {
		return "", index, false
	}

	return b.String(), closeBracket + 1, true
}

func skipTSConstAssertion(src string, index, end int) int {
	i := skipWhitespaceAndComments(src, index)
	if i+1 >= end || src[i] != 'a' || src[i+1] != 's' {
		return index
	}
	if i+2 < end && isIdentifierPart(src[i+2]) {
		return index
	}
	name, next := readIdentifier(src, skipWhitespaceAndComments(src, i+2))
	if name != "const" {
		return index
	}

	return next
}

func isSelfClosingJSXTag(src string, tagEnd int) bool {
	i := tagEnd - 1
	for i >= 0 && isWhitespaceByte(src[i]) {
		i--
	}

	return i >= 0 && src[i] == '/'
}

func readStaticJSXTextChildren(src string, start int, name string) (string, bool) {
	closeStart, ok := findJSXClosingTag(src, start, name)
	if !ok {
		return "", false
	}
	inner := strings.TrimSpace(src[start:closeStart])
	if inner == "" || strings.Contains(inner, "{") {
		return "", false
	}
	if strings.IndexByte(inner, '&') >= 0 {
		return html.UnescapeString(inner), true
	}

	return inner, true
}

func findJSXClosingTag(src string, start int, name string) (int, bool) {
	depth := 1
	for i := start; i < len(src); {
		if next, ok := skipIgnoredToken(src, i); ok {
			i = next
			continue
		}
		if src[i] != '<' {
			i++
			continue
		}
		if i+1 < len(src) && src[i+1] == '/' && strings.HasPrefix(src[i+2:], name) {
			j := i + 2 + len(name)
			if j < len(src) && isJSXNamePart(src[j]) {
				i++
				continue
			}
			j = skipWhitespaceAndComments(src, j)
			if j < len(src) && src[j] == '>' {
				depth--
				if depth == 0 {
					return i, true
				}
			}
			i++
			continue
		}
		if i+1 < len(src) && src[i+1] != '/' && src[i+1] != '!' {
			openName, nameEnd, ok := readJSXElementName(src, i+1)
			if ok && openName == name {
				tagEnd, ok := findJSXTagEnd(src, nameEnd)
				if ok && !isSelfClosingJSXTag(src, tagEnd) {
					depth++
				}
			}
		}
		i++
	}

	return 0, false
}

func skipQuotedJSXAttribute(src string, index int) int {
	quote := src[index]
	if i := strings.IndexByte(src[index+1:], quote); i >= 0 {
		return index + 1 + i + 1
	}

	return len(src) + 1
}

func skipJSXIgnoredToken(src string, index int) (int, bool) {
	if index >= len(src) {
		return index, false
	}
	if src[index] == '\'' || src[index] == '"' {
		return skipQuotedJSXAttribute(src, index), true
	}

	return skipIgnoredToken(src, index)
}

func isJSXNameStart(ch byte) bool {
	return isIdentifierStart(ch)
}

func isJSXNamePart(ch byte) bool {
	return isIdentifierPart(ch) || ch == '.' || ch == ':'
}

func isJSXAttributeNamePart(ch byte) bool {
	return isIdentifierPart(ch) || ch == '-' || ch == ':'
}

func parseStaticStringLiteral(src string, index int) (string, int, bool) {
	if index >= len(src) || !isStringQuote(src[index]) {
		return "", index, false
	}

	quote := src[index]
	raw, next, ok := readStringLiteralContent(src, index)
	if !ok {
		return "", next, false
	}
	if quote == '`' && strings.Contains(raw, "${") {
		return "", next, false
	}

	return unescapeJavaScriptString(raw), next, true
}

func readStringLiteralContent(src string, index int) (string, int, bool) {
	quote := src[index]
	var target string
	switch quote {
	case '\'':
		target = "'\\"
	case '"':
		target = "\"\\"
	case '`':
		target = "`\\"
	default:
		return "", index, false
	}

	i := index + 1
	for i < len(src) {
		pos := strings.IndexAny(src[i:], target)
		if pos < 0 {
			return "", len(src), false
		}
		i += pos
		if src[i] == quote {
			return src[index+1 : i], i + 1, true
		}
		if i+1 >= len(src) {
			return "", len(src), false
		}
		i += 2
	}

	return "", len(src), false
}

func unescapeJavaScriptString(raw string) string {
	if strings.IndexByte(raw, '\\') < 0 {
		return strings.Clone(raw)
	}

	var b strings.Builder
	b.Grow(len(raw))
	for i := 0; i < len(raw); i++ {
		if raw[i] != '\\' || i+1 >= len(raw) {
			b.WriteByte(raw[i])
			continue
		}

		i++
		i = writeJavaScriptEscape(&b, raw, i)
	}

	return b.String()
}

func writeJavaScriptEscape(b *strings.Builder, raw string, index int) int {
	switch raw[index] {
	case '\n', '\r':
		return index
	case '"', '\'', '\\', '`':
		b.WriteByte(raw[index])
	case 'b':
		b.WriteByte('\b')
	case 'f':
		b.WriteByte('\f')
	case 'n':
		b.WriteByte('\n')
	case 'r':
		b.WriteByte('\r')
	case 't':
		b.WriteByte('\t')
	case 'u':
		return writeUnicodeEscape(b, raw, index)
	case 'v':
		b.WriteByte('\v')
	case 'x':
		return writeHexEscape(b, raw, index)
	default:
		b.WriteByte(raw[index])
	}

	return index
}

func writeUnicodeEscape(b *strings.Builder, raw string, index int) int {
	if index+1 < len(raw) && raw[index+1] == '{' {
		end := strings.IndexByte(raw[index+2:], '}')
		if end >= 0 {
			hex := raw[index+2 : index+2+end]
			if value, err := strconv.ParseInt(hex, 16, 32); err == nil {
				b.WriteRune(rune(value))
				return index + 2 + end
			}
		}
	}
	if index+4 < len(raw) {
		hex := raw[index+1 : index+5]
		if value, err := strconv.ParseInt(hex, 16, 32); err == nil {
			b.WriteRune(rune(value))
			return index + 4
		}
	}

	b.WriteByte(raw[index])

	return index
}

func writeHexEscape(b *strings.Builder, raw string, index int) int {
	if index+2 < len(raw) {
		hex := raw[index+1 : index+3]
		if value, err := strconv.ParseUint(hex, 16, 8); err == nil {
			b.WriteByte(byte(value))
			return index + 2
		}
	}

	b.WriteByte(raw[index])

	return index
}

func findMatchingDelimiter(src string, open int, openCh, closeCh byte) (int, bool) {
	depth := 0
	for i := open; i < len(src); {
		if next, ok := skipIgnoredToken(src, i); ok {
			i = next
			continue
		}

		switch src[i] {
		case openCh:
			depth++
		case closeCh:
			depth--
			if depth == 0 {
				return i, true
			}
		}
		i++
	}

	return 0, false
}

func findTypeArgumentEnd(src string, open int) (int, bool) {
	depth := 0
	for i := open; i < len(src); {
		if next, ok := skipIgnoredToken(src, i); ok {
			i = next
			continue
		}

		switch src[i] {
		case '<':
			depth++
		case '>':
			// The '>' of an arrow function type (() => void) does not close
			// a type argument list.
			if i > open && src[i-1] == '=' {
				break
			}
			depth--
			if depth == 0 {
				return i, true
			}
		}
		i++
	}

	return 0, false
}

type extractSourceRange struct {
	start int
	end   int
}

func skipIgnoredToken(src string, index int) (int, bool) {
	if index >= len(src) {
		return index, false
	}

	switch src[index] {
	case '\'', '"', '`':
		return skipStringLiteral(src, index), true
	case '/':
		if next, ok := skipComment(src, index); ok {
			return next, true
		}
		return skipRegexLiteral(src, index)
	default:
		return index, false
	}
}

// skipRegexLiteral skips a JavaScript regular expression literal starting at '/'.
// It uses a lookbehind heuristic to distinguish regex literals from division.
func skipRegexLiteral(src string, index int) (int, bool) {
	if index >= len(src) || src[index] != '/' || !canStartRegexLiteral(src, index) {
		return index, false
	}

	inClass := false
	for i := index + 1; i < len(src); i++ {
		switch src[i] {
		case '\\':
			if i+1 >= len(src) {
				return index, false
			}
			i++
		case '\n', '\r':
			return index, false
		case '[':
			if !inClass {
				inClass = true
				if i+1 < len(src) && src[i+1] == '^' {
					i++
				}
				// A ']' immediately after '[' or '[^' is a literal character.
				if i+1 < len(src) && src[i+1] == ']' {
					i++
				}
			}
		case ']':
			inClass = false
		case '/':
			if inClass {
				continue
			}
			i++
			for i < len(src) && isRegexFlag(src[i]) {
				i++
			}
			return i, true
		}
	}

	return index, false
}

func canStartRegexLiteral(src string, index int) bool {
	i := index - 1
	for i >= 0 && unicode.IsSpace(rune(src[i])) {
		i--
	}
	if i < 0 {
		return true
	}

	ch := src[i]
	switch ch {
	case ')', ']', '"', '\'', '`':
		return false
	case '+', '-':
		if i > 0 && src[i-1] == ch {
			return false
		}
		return true
	}

	if !isIdentifierPart(ch) {
		return true
	}

	end := i + 1
	for i >= 0 && isIdentifierPart(src[i]) {
		i--
	}

	return isRegexPrefixKeyword(src[i+1 : end])
}

func isRegexPrefixKeyword(word string) bool {
	switch word {
	case "return", "throw", "case", "else", "typeof", "void", "delete",
		"await", "yield", "new", "in", "of", "instanceof", "extends",
		"do", "with":
		return true
	default:
		return false
	}
}

func isRegexFlag(ch byte) bool {
	return ('a' <= ch && ch <= 'z') || ('A' <= ch && ch <= 'Z')
}

func skipStringLiteral(src string, index int) int {
	if index >= len(src) {
		return index
	}
	if src[index] == '`' {
		end, _, ok := scanTemplateLiteral(src, index)
		if !ok {
			return len(src)
		}
		return end
	}

	quote := src[index]
	for i := index + 1; i < len(src); i++ {
		if src[i] == '\\' {
			i++
			continue
		}
		if src[i] == quote {
			return i + 1
		}
	}

	return len(src)
}

// scanTemplateLiteral walks a template literal starting at a backtick.
// It returns the index after the closing backtick and the body ranges of
// each top-level ${...} interpolation so callers can extract from them.
func scanTemplateLiteral(src string, start int) (int, []extractSourceRange, bool) {
	if start >= len(src) || src[start] != '`' {
		return start, nil, false
	}

	expressions := make([]extractSourceRange, 0)
	for i := start + 1; i < len(src); {
		switch src[i] {
		case '\\':
			if i+1 >= len(src) {
				return len(src), nil, false
			}
			i += 2
		case '`':
			return i + 1, expressions, true
		case '$':
			if i+1 < len(src) && src[i+1] == '{' {
				closeIdx, ok := findMatchingDelimiter(src, i+1, '{', '}')
				if !ok {
					return len(src), nil, false
				}
				expressions = append(expressions, extractSourceRange{
					start: i + 2,
					end:   closeIdx,
				})
				i = closeIdx + 1
				continue
			}
			i++
		default:
			i++
		}
	}

	return len(src), nil, false
}

func skipComment(src string, index int) (int, bool) {
	if index >= len(src) || src[index] != '/' || index+1 >= len(src) {
		return index, false
	}

	switch src[index+1] {
	case '/':
		end := strings.IndexByte(src[index+2:], '\n')
		if end < 0 {
			return len(src), true
		}
		return index + 2 + end + 1, true
	case '*':
		end := strings.Index(src[index+2:], "*/")
		if end < 0 {
			return len(src), true
		}
		return index + 2 + end + 2, true
	default:
		return index, false
	}
}

func isWhitespaceByte(ch byte) bool {
	return ch == ' ' || ch == '\t' || ch == '\n' || ch == '\r' || ch == '\f' || ch == '\v'
}

func skipWhitespaceAndComments(src string, index int) int {
	for i := index; i < len(src); {
		for i < len(src) && isWhitespaceByte(src[i]) {
			i++
		}
		if i >= len(src) || src[i] != '/' {
			return i
		}

		next, ok := skipComment(src, i)
		if !ok {
			return i
		}
		i = next
	}

	return len(src)
}

func startsAtIdentifierBoundary(src string, index int) bool {
	return index <= 0 || !isIdentifierPart(src[index-1])
}

func readIdentifier(src string, index int) (string, int) {
	if index >= len(src) {
		return "", index
	}
	ch := src[index]
	if ch < 0x80 {
		if !isASCIIIdentifierStart(ch) {
			return "", index
		}
		i := index + 1
		for i < len(src) {
			c := src[i]
			if c < 0x80 {
				if !isASCIIIdentifierPart(c) {
					break
				}
				i++
			} else {
				return readIdentifierUnicode(src, index, i)
			}
		}
		return src[index:i], i
	}
	return readIdentifierUnicode(src, index, index)
}

func readIdentifierUnicode(src string, startIndex, startScan int) (string, int) {
	r, size := utf8.DecodeRuneInString(src[startScan:])
	if startScan == startIndex && !isIdentifierStartRune(r) {
		return "", startIndex
	}

	i := startScan + size
	for i < len(src) {
		r, size = utf8.DecodeRuneInString(src[i:])
		if r == utf8.RuneError && size == 1 {
			break
		}
		if !isIdentifierPartRune(r) {
			break
		}
		i += size
	}

	return src[startIndex:i], i
}

func isASCIIIdentifierStart(ch byte) bool {
	return ch == '_' || ch == '$' || ('A' <= ch && ch <= 'Z') || ('a' <= ch && ch <= 'z')
}

func isASCIIIdentifierPart(ch byte) bool {
	return isASCIIIdentifierStart(ch) || ('0' <= ch && ch <= '9')
}

func isDecimalDigit(ch byte) bool {
	return '0' <= ch && ch <= '9'
}

func isHexDigit(ch byte) bool {
	return isDecimalDigit(ch) || ('A' <= ch && ch <= 'F') || ('a' <= ch && ch <= 'f')
}

func isBinaryDigit(ch byte) bool {
	return ch == '0' || ch == '1'
}

func isOctalDigit(ch byte) bool {
	return '0' <= ch && ch <= '7'
}

func readNumericPropertyKey(src string, index int) (string, int) {
	if index+1 < len(src) && src[index] == '0' {
		switch src[index+1] {
		case 'x', 'X':
			return readPrefixedNumericPropertyKey(src, index, isHexDigit)
		case 'b', 'B':
			return readPrefixedNumericPropertyKey(src, index, isBinaryDigit)
		case 'o', 'O':
			return readPrefixedNumericPropertyKey(src, index, isOctalDigit)
		}
	}

	i := index + 1
	for i < len(src) && (isDecimalDigit(src[i]) || src[i] == '_') {
		i++
	}
	if i < len(src) && src[i] == 'n' {
		i++
	}

	return src[index:i], i
}

func readPrefixedNumericPropertyKey(src string, index int, isDigit func(byte) bool) (string, int) {
	i := index + 2
	for i < len(src) && (isDigit(src[i]) || src[i] == '_') {
		i++
	}
	if i < len(src) && src[i] == 'n' {
		i++
	}

	return src[index:i], i
}

func isIdentifierStartRune(r rune) bool {
	return r == '_' || r == '$' || unicode.IsLetter(r)
}

func isIdentifierPartRune(r rune) bool {
	return isIdentifierStartRune(r) ||
		unicode.IsDigit(r) ||
		unicode.IsMark(r) ||
		r == '\u200c' ||
		r == '\u200d'
}

func isIdentifierStart(ch byte) bool {
	return ch == '_' || ch == '$' || ('A' <= ch && ch <= 'Z') || ('a' <= ch && ch <= 'z') || ch >= 0xc0
}

func isIdentifierPart(ch byte) bool {
	return isIdentifierStart(ch) || ('0' <= ch && ch <= '9') || ch >= 0x80
}

func isStringQuote(ch byte) bool {
	return ch == '\'' || ch == '"' || ch == '`'
}

func sourceLine(src string, index int) int {
	if index > len(src) {
		index = len(src)
	}

	return strings.Count(src[:index], "\n") + 1
}

func normalizedExtractFilename(path string) string {
	normalizedPath := path
	if wd, err := os.Getwd(); err == nil {
		if rel, err := filepath.Rel(wd, path); err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			normalizedPath = rel
		}
	}

	withoutExt := strings.TrimSuffix(filepath.ToSlash(normalizedPath), filepath.Ext(normalizedPath))
	segments := strings.Split(withoutExt, "/")
	normalized := make([]string, 0, len(segments))
	for _, segment := range segments {
		if part := normalizeExtractFilenameSegment(segment); part != "" {
			normalized = append(normalized, part)
		}
	}
	if len(normalized) == 0 {
		return "message"
	}

	return strings.Join(normalized, ".")
}

func normalizeExtractFilenameSegment(segment string) string {
	trimmed := strings.Trim(segment, "._- ")
	var b strings.Builder
	var previousWasSeparator bool
	var previousWasLowerOrDigit bool

	for i, r := range trimmed {
		if unicode.IsUpper(r) {
			if i > 0 && previousWasLowerOrDigit && !previousWasSeparator {
				b.WriteByte('-')
			}
			b.WriteRune(unicode.ToLower(r))
			previousWasSeparator = false
			previousWasLowerOrDigit = false
			continue
		}

		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(unicode.ToLower(r))
			previousWasSeparator = false
			previousWasLowerOrDigit = unicode.IsLower(r) || unicode.IsDigit(r)
			continue
		}

		if b.Len() > 0 && !previousWasSeparator {
			b.WriteByte('-')
			previousWasSeparator = true
		}
		previousWasLowerOrDigit = false
	}

	return strings.Trim(b.String(), "-")
}
