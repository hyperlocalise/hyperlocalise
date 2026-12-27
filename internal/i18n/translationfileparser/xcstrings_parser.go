package translationfileparser

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
)

const xcstringsEscapedBaseKeyPrefix = "%xcs:"

// XCStringsParser parses Apple Xcode string catalog (.xcstrings) files.
type XCStringsParser struct{}

type xcstringsPathStep struct {
	kind   string
	name   string
	option string
}

type xcstringsLeafRef struct {
	key   string
	steps []xcstringsPathStep
}

func (p XCStringsParser) Parse(content []byte) (map[string]string, error) {
	values, _, _, err := parseXCStringsCatalog(content, "")
	return values, err
}

func (p XCStringsParser) ParseWithContext(content []byte) (map[string]string, map[string]string, error) {
	values, contextByKey, _, err := parseXCStringsCatalog(content, "")
	return values, contextByKey, err
}

// ParseIngestEntries parses Apple .xcstrings catalogs and extracts optional max-length metadata.
func (p XCStringsParser) ParseIngestEntries(content []byte, locale string) (map[string]IngestEntry, error) {
	values, contextByKey, maxLengthByKey, err := parseXCStringsCatalog(content, strings.TrimSpace(locale))
	if err != nil {
		return nil, err
	}
	return applyContextByKey(applyMaxLengthByKey(IngestEntriesFromStringMap(values), maxLengthByKey), contextByKey), nil
}

// ParseXCStringsLocale parses values for one localization inside a string catalog.
// It is used by local target-file checks because .xcstrings can hold more than one locale.
func ParseXCStringsLocale(content []byte, locale string) (map[string]string, error) {
	values, _, _, err := parseXCStringsCatalog(content, strings.TrimSpace(locale))
	return values, err
}

func parseXCStringsCatalog(content []byte, locale string) (map[string]string, map[string]string, map[string]int, error) {
	sourceMode := strings.TrimSpace(locale) == ""
	targetLocale := strings.TrimSpace(locale)

	out := map[string]string{}
	contextByKey := map[string]string{}
	maxLengthByKey := map[string]int{}

	err := eachXCStringsEntry(content, func(sourceLanguage, key string, value any) error {
		// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
		entry, err := xcstringsObjectValue(value, "strings."+key)
		if err != nil {
			return err
		}
		if !xcstringsEntryShouldTranslate(entry) {
			// Xcode marks strings such as brand names "Don't Translate"; they keep the source.
			return nil
		}

		entryMaxLength := xcstringsEntryMaxLength(entry)
		baseContext := xcstringsEntryContext(entry, sourceLanguage)
		if sourceMode {
			refs, err := xcstringsSourceLeafRefs(key, entry, sourceLanguage)
			if err != nil {
				return err
			}
			for _, ref := range refs {
				translatedValue, ok, err := xcstringsValueForRef(entry, sourceLanguage, ref)
				if err != nil {
					return err
				}
				if !ok {
					translatedValue = key
				}
				out[ref.key] = translatedValue
				if entryMaxLength > 0 {
					maxLengthByKey[ref.key] = entryMaxLength
				}
				if ctx := xcstringsLeafContext(baseContext, ref.steps); ctx != "" {
					contextByKey[ref.key] = ctx
				}
			}
			return nil
		}

		locs, ok, err := xcstringsOptionalObjectField(entry, "localizations")
		if err != nil {
			return err
		}
		if !ok {
			return nil
		}
		entryTargetLocale, ok := resolveXCStringsLocalizationKey(targetLocale, xcstringsLocalizationKeys(locs))
		if !ok {
			return nil
		}
		locRaw := locs[entryTargetLocale]
		// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
		loc, err := xcstringsObjectValue(locRaw, "strings."+key+".localizations."+entryTargetLocale)
		if err != nil {
			return err
		}
		leaves := map[string]string{}
		if _, err := collectXCStringsLeaves(key, loc, leaves, contextByKey, baseContext, nil); err != nil {
			return err
		}
		for leafKey, leafValue := range leaves {
			if _, exists := out[leafKey]; !exists && entryMaxLength > 0 {
				maxLengthByKey[leafKey] = entryMaxLength
			}
			out[leafKey] = leafValue
		}
		return nil
	})
	if err != nil {
		return nil, nil, nil, err
	}

	if len(maxLengthByKey) == 0 {
		maxLengthByKey = nil
	}

	return out, contextByKey, maxLengthByKey, nil
}

func decodeXCStringsObject(content []byte) (map[string]any, error) {
	decoder := json.NewDecoder(bytes.NewReader(trimUTF8BOM(content)))
	decoder.UseNumber()
	var root map[string]any
	if err := decoder.Decode(&root); err != nil {
		return nil, fmt.Errorf("xcstrings decode: %w", err)
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		if err == nil {
			return nil, fmt.Errorf("xcstrings decode: multiple JSON values")
		}
		return nil, fmt.Errorf("xcstrings decode trailing content: %w", err)
	}
	if root == nil {
		return nil, fmt.Errorf("xcstrings decode: expected JSON object")
	}
	return root, nil
}

func xcstringsObjectField(obj map[string]any, name string) (map[string]any, error) {
	raw, ok := obj[name]
	if !ok {
		return nil, fmt.Errorf("xcstrings: missing %q object", name)
	}
	return xcstringsObjectValue(raw, name)
}

func xcstringsOptionalObjectField(obj map[string]any, name string) (map[string]any, bool, error) {
	raw, ok := obj[name]
	if !ok {
		return nil, false, nil
	}
	child, err := xcstringsObjectValue(raw, name)
	return child, true, err
}

func xcstringsObjectValue(raw any, label string) (map[string]any, error) {
	obj, ok := raw.(map[string]any)
	if !ok {
		return nil, fmt.Errorf("xcstrings: %s must be an object", label)
	}
	return obj, nil
}

func xcstringsSourceLeafRefs(entryKey string, entry map[string]any, sourceLanguage string) ([]xcstringsLeafRef, error) {
	locs, hasLocs, err := xcstringsOptionalObjectField(entry, "localizations")
	if err != nil {
		return nil, err
	}
	if !hasLocs || len(locs) == 0 {
		return []xcstringsLeafRef{{key: xcstringsKeyForSteps(entryKey, nil)}}, nil
	}

	if sourceLanguage != "" {
		if raw, ok := locs[sourceLanguage]; ok {
			// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
			loc, err := xcstringsObjectValue(raw, "localizations."+sourceLanguage)
			if err != nil {
				return nil, err
			}
			refs := []xcstringsLeafRef{}
			if _, err := collectXCStringsLeafRefs(entryKey, loc, nil, &refs); err != nil {
				return nil, err
			}
			if len(refs) > 0 {
				return refs, nil
			}
			if xcstringsLocalizationHasStructuredContainers(loc) {
				return nil, fmt.Errorf("xcstrings key %q: source localization %q has no supported stringUnit values", entryKey, sourceLanguage)
			}
		}
		if xcstringsLocalizationsHaveStructuredLeaves(locs) {
			return nil, fmt.Errorf("xcstrings key %q: source localization %q is required for variants or substitutions", entryKey, sourceLanguage)
		}
		return []xcstringsLeafRef{{key: xcstringsKeyForSteps(entryKey, nil)}}, nil
	}

	if len(locs) == 1 {
		for locName, raw := range locs {
			// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
			loc, err := xcstringsObjectValue(raw, "localizations."+locName)
			if err != nil {
				return nil, err
			}
			refs := []xcstringsLeafRef{}
			if _, err := collectXCStringsLeafRefs(entryKey, loc, nil, &refs); err != nil {
				return nil, err
			}
			if len(refs) > 0 {
				return refs, nil
			}
		}
	}
	if xcstringsLocalizationsHaveStructuredLeaves(locs) {
		return nil, fmt.Errorf("xcstrings key %q: sourceLanguage is required for variant or substitution entries", entryKey)
	}
	return []xcstringsLeafRef{{key: xcstringsKeyForSteps(entryKey, nil)}}, nil
}

func xcstringsValueForRef(entry map[string]any, sourceLanguage string, ref xcstringsLeafRef) (string, bool, error) {
	locs, hasLocs, err := xcstringsOptionalObjectField(entry, "localizations")
	if err != nil {
		return "", false, err
	}
	if !hasLocs || len(locs) == 0 {
		return "", false, nil
	}

	if sourceLanguage != "" {
		if raw, ok := locs[sourceLanguage]; ok {
			// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
			loc, err := xcstringsObjectValue(raw, "localizations."+sourceLanguage)
			if err != nil {
				return "", false, err
			}
			return xcstringsValueAtSteps(loc, ref.steps)
		}
		return "", false, nil
	}

	if len(locs) == 1 {
		for locName, raw := range locs {
			// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
			loc, err := xcstringsObjectValue(raw, "localizations."+locName)
			if err != nil {
				return "", false, err
			}
			return xcstringsValueAtSteps(loc, ref.steps)
		}
	}
	return "", false, nil
}

func collectXCStringsLeaves(baseKey string, loc map[string]any, out map[string]string, contextByKey map[string]string, baseContext string, steps []xcstringsPathStep) (int, error) {
	count := 0
	if raw, ok := loc["stringUnit"]; ok {
		unit, err := xcstringsObjectValue(raw, "stringUnit")
		if err != nil {
			return 0, err
		}
		value, ok, err := xcstringsStringUnitValue(unit)
		if err != nil {
			return 0, err
		}
		if !ok {
			return count, nil
		}
		key := xcstringsKeyForSteps(baseKey, steps)
		out[key] = value
		if ctx := xcstringsLeafContext(baseContext, steps); ctx != "" {
			contextByKey[key] = ctx
		}
		count++
	}

	variationCount, err := collectXCStringsVariationLeaves(baseKey, loc, out, contextByKey, baseContext, steps)
	if err != nil {
		return 0, err
	}
	count += variationCount

	substitutionCount, err := collectXCStringsSubstitutionLeaves(baseKey, loc, out, contextByKey, baseContext, steps)
	if err != nil {
		return 0, err
	}
	count += substitutionCount

	return count, nil
}

func collectXCStringsLeafRefs(baseKey string, loc map[string]any, steps []xcstringsPathStep, refs *[]xcstringsLeafRef) (int, error) {
	count := 0
	if raw, ok := loc["stringUnit"]; ok {
		unit, err := xcstringsObjectValue(raw, "stringUnit")
		if err != nil {
			return 0, err
		}
		if _, ok, err := xcstringsStringUnitValue(unit); err != nil {
			return 0, err
		} else if !ok {
			return 0, fmt.Errorf("xcstrings key %q: stringUnit.value is required in source localization", baseKey)
		}
		// BOLT OPTIMIZATION: Optimize slice cloning to avoid multiple allocations.
		stepsCopy := make([]xcstringsPathStep, len(steps))
		copy(stepsCopy, steps)
		*refs = append(*refs, xcstringsLeafRef{key: xcstringsKeyForSteps(baseKey, steps), steps: stepsCopy})
		count++
	}

	variations, ok, err := xcstringsOptionalObjectField(loc, "variations")
	if err != nil {
		return 0, err
	}
	if ok {
		// BOLT OPTIMIZATION: Avoid redundant O(N log N) sorting of keys as the result
		// is appended to a slice where order doesn't impact correctness.
		for dimension, rawOptions := range variations {
			// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
			options, err := xcstringsObjectValue(rawOptions, "variations."+dimension)
			if err != nil {
				return 0, err
			}
			for option, rawChild := range options {
				// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
				child, err := xcstringsObjectValue(rawChild, "variations."+dimension+"."+option)
				if err != nil {
					return 0, err
				}
				// BOLT OPTIMIZATION: Optimize slice cloning to avoid multiple allocations.
				childSteps := make([]xcstringsPathStep, len(steps)+1)
				copy(childSteps, steps)
				childSteps[len(steps)] = xcstringsPathStep{kind: "variation", name: dimension, option: option}

				childCount, err := collectXCStringsLeafRefs(baseKey, child, childSteps, refs)
				if err != nil {
					return 0, err
				}
				count += childCount
			}
		}
	}

	substitutions, ok, err := xcstringsOptionalObjectField(loc, "substitutions")
	if err != nil {
		return 0, err
	}
	if ok {
		// BOLT OPTIMIZATION: Avoid redundant O(N log N) sorting of keys.
		for name, rawChild := range substitutions {
			// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
			child, err := xcstringsObjectValue(rawChild, "substitutions."+name)
			if err != nil {
				return 0, err
			}
			// BOLT OPTIMIZATION: Optimize slice cloning.
			childSteps := make([]xcstringsPathStep, len(steps)+1)
			copy(childSteps, steps)
			childSteps[len(steps)] = xcstringsPathStep{kind: "substitution", name: name}

			childCount, err := collectXCStringsLeafRefs(baseKey, child, childSteps, refs)
			if err != nil {
				return 0, err
			}
			count += childCount
		}
	}

	return count, nil
}

func collectXCStringsVariationLeaves(baseKey string, loc map[string]any, out map[string]string, contextByKey map[string]string, baseContext string, steps []xcstringsPathStep) (int, error) {
	variations, ok, err := xcstringsOptionalObjectField(loc, "variations")
	if err != nil {
		return 0, err
	}
	if !ok {
		return 0, nil
	}

	count := 0
	// BOLT OPTIMIZATION: Avoid redundant sorting of map keys during leaf collection.
	for dimension, rawOptions := range variations {
		// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
		options, err := xcstringsObjectValue(rawOptions, "variations."+dimension)
		if err != nil {
			return 0, err
		}
		for option, rawChild := range options {
			// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
			child, err := xcstringsObjectValue(rawChild, "variations."+dimension+"."+option)
			if err != nil {
				return 0, err
			}
			// BOLT OPTIMIZATION: Optimize slice cloning.
			childSteps := make([]xcstringsPathStep, len(steps)+1)
			copy(childSteps, steps)
			childSteps[len(steps)] = xcstringsPathStep{kind: "variation", name: dimension, option: option}

			childCount, err := collectXCStringsLeaves(baseKey, child, out, contextByKey, baseContext, childSteps)
			if err != nil {
				return 0, err
			}
			count += childCount
		}
	}
	return count, nil
}

func collectXCStringsSubstitutionLeaves(baseKey string, loc map[string]any, out map[string]string, contextByKey map[string]string, baseContext string, steps []xcstringsPathStep) (int, error) {
	substitutions, ok, err := xcstringsOptionalObjectField(loc, "substitutions")
	if err != nil {
		return 0, err
	}
	if !ok {
		return 0, nil
	}

	count := 0
	// BOLT OPTIMIZATION: Avoid redundant sorting of map keys.
	for name, rawChild := range substitutions {
		// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
		child, err := xcstringsObjectValue(rawChild, "substitutions."+name)
		if err != nil {
			return 0, err
		}
		// BOLT OPTIMIZATION: Optimize slice cloning.
		childSteps := make([]xcstringsPathStep, len(steps)+1)
		copy(childSteps, steps)
		childSteps[len(steps)] = xcstringsPathStep{kind: "substitution", name: name}

		childCount, err := collectXCStringsLeaves(baseKey, child, out, contextByKey, baseContext, childSteps)
		if err != nil {
			return 0, err
		}
		count += childCount
	}
	return count, nil
}

func xcstringsStringUnitValue(unit map[string]any) (string, bool, error) {
	raw, ok := unit["value"]
	if !ok {
		return "", false, nil
	}
	value, ok := raw.(string)
	if !ok {
		return "", false, fmt.Errorf("xcstrings: stringUnit.value must be a string")
	}
	return value, true, nil
}

func xcstringsValueAtSteps(loc map[string]any, steps []xcstringsPathStep) (string, bool, error) {
	current := loc
	for _, step := range steps {
		switch step.kind {
		case "variation":
			variations, ok, err := xcstringsOptionalObjectField(current, "variations")
			if err != nil || !ok {
				return "", false, err
			}
			rawOptions, ok := variations[step.name]
			if !ok {
				return "", false, nil
			}
			// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
			options, err := xcstringsObjectValue(rawOptions, "variations."+step.name)
			if err != nil {
				return "", false, err
			}
			rawNext, ok := options[step.option]
			if !ok {
				return "", false, nil
			}
			// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
			next, err := xcstringsObjectValue(rawNext, "variations."+step.name+"."+step.option)
			if err != nil {
				return "", false, err
			}
			current = next
		case "substitution":
			substitutions, ok, err := xcstringsOptionalObjectField(current, "substitutions")
			if err != nil || !ok {
				return "", false, err
			}
			rawNext, ok := substitutions[step.name]
			if !ok {
				return "", false, nil
			}
			// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
			next, err := xcstringsObjectValue(rawNext, "substitutions."+step.name)
			if err != nil {
				return "", false, err
			}
			current = next
		default:
			return "", false, fmt.Errorf("xcstrings: unknown path step %q", step.kind)
		}
	}
	raw, ok := current["stringUnit"]
	if !ok {
		return "", false, nil
	}
	unit, err := xcstringsObjectValue(raw, "stringUnit")
	if err != nil {
		return "", false, err
	}
	value, ok, err := xcstringsStringUnitValue(unit)
	return value, ok, err
}

func xcstringsLocalizationsHaveStructuredLeaves(locs map[string]any) bool {
	for _, raw := range locs {
		loc, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		if xcstringsLocalizationHasStructuredContainers(loc) {
			return true
		}
	}
	return false
}

func xcstringsLocalizationHasStructuredContainers(loc map[string]any) bool {
	if _, ok := loc["variations"]; ok {
		return true
	}
	if _, ok := loc["substitutions"]; ok {
		return true
	}
	return false
}

func xcstringsKeyForSteps(baseKey string, steps []xcstringsPathStep) string {
	if len(steps) == 0 {
		return escapeXCStringsBaseKey(baseKey)
	}

	// BOLT OPTIMIZATION: Use strings.Builder to minimize allocations for compound keys.
	var b strings.Builder
	b.Grow(len(baseKey) + len(steps)*24) // Heuristic growth
	b.WriteString(escapeXCStringsBaseKey(baseKey))

	for _, step := range steps {
		switch step.kind {
		case "variation":
			b.WriteString("::")
			b.WriteString(step.name)
			b.WriteByte('.')
			b.WriteString(step.option)
		case "substitution":
			b.WriteString("::substitution.")
			b.WriteString(step.name)
		}
	}
	return b.String()
}

func escapeXCStringsBaseKey(key string) string {
	if !strings.Contains(key, "::") && !strings.HasPrefix(key, xcstringsEscapedBaseKeyPrefix) {
		return key
	}
	return xcstringsEscapedBaseKeyPrefix + base64.RawURLEncoding.EncodeToString([]byte(key))
}

// xcstringsEntryShouldTranslate is false for an entry Xcode marks "Don't Translate"
// (`"shouldTranslate": false`).
func xcstringsEntryShouldTranslate(entry map[string]any) bool {
	shouldTranslate, ok := entry["shouldTranslate"].(bool)
	return !ok || shouldTranslate
}

func xcstringsEntryMaxLength(entry map[string]any) int {
	if maxLength, ok := maxLengthFromObjectFields(entry); ok {
		return maxLength
	}
	if comment, ok := entry["comment"].(string); ok {
		if maxLength, ok := ParseMaxLengthFromComment(comment); ok {
			return maxLength
		}
	}
	return 0
}

func xcstringsEntryContext(entry map[string]any, sourceLanguage string) string {
	// BOLT OPTIMIZATION: Use strings.Builder instead of strings.Join to avoid intermediate slice allocations.
	var b strings.Builder
	if comment, ok := entry["comment"].(string); ok {
		if trimmed := strings.TrimSpace(comment); trimmed != "" {
			b.WriteString("Comment: ")
			b.WriteString(trimmed)
		}
	}
	if extractionState, ok := entry["extractionState"].(string); ok {
		if trimmed := strings.TrimSpace(extractionState); trimmed != "" {
			if b.Len() > 0 {
				b.WriteByte('\n')
			}
			b.WriteString("Extraction state: ")
			b.WriteString(trimmed)
		}
	}
	if sourceLanguage != "" {
		if b.Len() > 0 {
			b.WriteByte('\n')
		}
		b.WriteString("String catalog source language: ")
		b.WriteString(sourceLanguage)
	}
	return b.String()
}

func xcstringsLeafContext(base string, steps []xcstringsPathStep) string {
	// BOLT OPTIMIZATION: Use strings.Builder to avoid intermediate slice allocations.
	var b strings.Builder
	if trimmed := strings.TrimSpace(base); trimmed != "" {
		b.WriteString(trimmed)
	}
	for _, step := range steps {
		if b.Len() > 0 {
			b.WriteByte('\n')
		}
		switch step.kind {
		case "variation":
			b.WriteString("String catalog variation: ")
			b.WriteString(step.name)
			b.WriteByte('.')
			b.WriteString(step.option)
		case "substitution":
			b.WriteString("String catalog substitution: ")
			b.WriteString(step.name)
		}
	}
	return b.String()
}

// MarshalXCStrings rewrites target-locale stringUnit values while preserving catalog metadata.
func MarshalXCStrings(template, sourceTemplate []byte, values map[string]string, sourceLocale, targetLocale string) ([]byte, error) {
	return keepTextLayout(template, func(plain []byte) ([]byte, error) {
		if strings.TrimSpace(targetLocale) != "" && bytes.Equal(template, sourceTemplate) {
			content, err := marshalXCStringsStream(plain, values, sourceLocale, strings.TrimSpace(targetLocale))
			if !errors.Is(err, errXCStringsNotStreamable) {
				return content, err
			}
		}
		return marshalXCStrings(plain, sourceTemplate, values, sourceLocale, targetLocale)
	})
}

// marshalXCStrings decodes both catalogs whole. marshalXCStringsStream writes the common case, a
// catalog that is its own source, with far less memory.
func marshalXCStrings(template, sourceTemplate []byte, values map[string]string, sourceLocale, targetLocale string) ([]byte, error) {
	targetLocale = strings.TrimSpace(targetLocale)
	if targetLocale == "" {
		return nil, fmt.Errorf("xcstrings marshal: target locale is required")
	}

	root, err := decodeXCStringsObject(template)
	if err != nil {
		return nil, err
	}
	sourceRoot, err := decodeXCStringsObject(sourceTemplate)
	if err != nil {
		return nil, fmt.Errorf("xcstrings source template: %w", err)
	}

	stringsNode, err := xcstringsObjectField(root, "strings")
	if err != nil {
		return nil, err
	}
	sourceStrings, err := xcstringsObjectField(sourceRoot, "strings")
	if err != nil {
		return nil, fmt.Errorf("xcstrings source template: %w", err)
	}

	if strings.TrimSpace(sourceLocale) == "" {
		if sourceLanguage, ok := sourceRoot["sourceLanguage"].(string); ok {
			sourceLocale = strings.TrimSpace(sourceLanguage)
		}
	}

	// BOLT OPTIMIZATION: Avoid redundant O(N log N) sorting as json.MarshalIndent
	// below will handle deterministic sorting for the final output.
	for key, value := range sourceStrings {
		// BOLT OPTIMIZATION: Use string concatenation instead of fmt.Sprintf
		sourceEntry, err := xcstringsObjectValue(value, "source strings."+key)
		if err != nil {
			return nil, err
		}
		targetEntry, err := ensureXCStringsCatalogEntry(stringsNode, key, sourceEntry)
		if err != nil {
			return nil, err
		}

		if err := translateXCStringsEntry(key, sourceEntry, targetEntry, values, sourceLocale, targetLocale); err != nil {
			return nil, err
		}
	}

	// Keep the catalog's own key order and Xcode's "key" : value spelling, so a
	// write changes only the lines it translates and Xcode does not reformat it.
	content, err := marshalJSONInTemplateOrder(root, template, xcstringsSeparator(template))
	if err != nil {
		return nil, fmt.Errorf("xcstrings encode: %w", err)
	}
	return content, nil
}

// xcstringsSeparator returns what the catalog has between a key and its value.
func xcstringsSeparator(template []byte) string {
	if bytes.Contains(template, []byte(`" : `)) {
		return " : "
	}
	return ": "
}

// translateXCStringsEntry writes the translations of one string into targetEntry. The two entries
// may be the same object.
func translateXCStringsEntry(key string, sourceEntry, targetEntry map[string]any, values map[string]string, sourceLocale, targetLocale string) error {
	refs, err := xcstringsSourceLeafRefs(key, sourceEntry, sourceLocale)
	if err != nil {
		return err
	}
	sourceLoc := xcstringsLocalizationObject(sourceEntry, sourceLocale)
	for _, ref := range refs {
		value, ok := values[ref.key]
		if !ok {
			continue
		}
		localizations, err := ensureXCStringsObjectField(targetEntry, "localizations")
		if err != nil {
			return err
		}
		targetLoc, err := ensureXCStringsObjectChild(localizations, targetLocale, sourceLoc)
		if err != nil {
			return err
		}
		if err := setXCStringsValue(targetLoc, sourceLoc, ref.steps, value); err != nil {
			return fmt.Errorf("xcstrings key %q: %w", ref.key, err)
		}
	}
	return nil
}

func xcstringsLocalizationObject(entry map[string]any, locale string) map[string]any {
	if strings.TrimSpace(locale) == "" {
		return nil
	}
	locs, ok, err := xcstringsOptionalObjectField(entry, "localizations")
	if err != nil || !ok {
		return nil
	}
	loc, ok := locs[locale].(map[string]any)
	if !ok {
		return nil
	}
	return loc
}

func ensureXCStringsObjectField(parent map[string]any, key string) (map[string]any, error) {
	raw, ok := parent[key]
	if !ok {
		child := map[string]any{}
		parent[key] = child
		return child, nil
	}
	child, ok := raw.(map[string]any)
	if !ok {
		return nil, fmt.Errorf("xcstrings: %s must be an object", key)
	}
	return child, nil
}

func ensureXCStringsObjectChild(parent map[string]any, key string, source map[string]any) (map[string]any, error) {
	raw, ok := parent[key]
	if ok {
		return xcstringsObjectValue(raw, key)
	}
	if source != nil {
		if cloned, ok := cloneXCStringsSkeleton(source).(map[string]any); ok {
			parent[key] = cloned
			return cloned, nil
		}
	}
	child := map[string]any{}
	parent[key] = child
	return child, nil
}

func ensureXCStringsCatalogEntry(parent map[string]any, key string, source map[string]any) (map[string]any, error) {
	raw, ok := parent[key]
	if ok {
		return xcstringsObjectValue(raw, key)
	}
	cloned, ok := cloneXCStringsJSONValue(source).(map[string]any)
	if !ok {
		return nil, fmt.Errorf("xcstrings: source entry %s must be an object", key)
	}
	parent[key] = cloned
	return cloned, nil
}

func setXCStringsValue(targetLoc, sourceLoc map[string]any, steps []xcstringsPathStep, value string) error {
	if len(steps) == 0 {
		return setXCStringsStringUnitValue(targetLoc, value)
	}

	step := steps[0]
	switch step.kind {
	case "variation":
		targetVariations, err := ensureXCStringsObjectField(targetLoc, "variations")
		if err != nil {
			return err
		}
		var sourceVariations map[string]any
		if sourceLoc != nil {
			sourceVariations, _, _ = xcstringsOptionalObjectField(sourceLoc, "variations")
		}
		sourceDimension := xcstringsObjectChildOrNil(sourceVariations, step.name)
		targetDimension, err := ensureXCStringsObjectChild(targetVariations, step.name, sourceDimension)
		if err != nil {
			return err
		}
		sourceChild := xcstringsObjectChildOrNil(sourceDimension, step.option)
		targetChild, err := ensureXCStringsObjectChild(targetDimension, step.option, sourceChild)
		if err != nil {
			return err
		}
		return setXCStringsValue(targetChild, sourceChild, steps[1:], value)
	case "substitution":
		targetSubstitutions, err := ensureXCStringsObjectField(targetLoc, "substitutions")
		if err != nil {
			return err
		}
		var sourceSubstitutions map[string]any
		if sourceLoc != nil {
			sourceSubstitutions, _, _ = xcstringsOptionalObjectField(sourceLoc, "substitutions")
		}
		sourceChild := xcstringsObjectChildOrNil(sourceSubstitutions, step.name)
		targetChild, err := ensureXCStringsObjectChild(targetSubstitutions, step.name, sourceChild)
		if err != nil {
			return err
		}
		return setXCStringsValue(targetChild, sourceChild, steps[1:], value)
	default:
		return fmt.Errorf("unknown xcstrings path step %q", step.kind)
	}
}

func setXCStringsStringUnitValue(loc map[string]any, value string) error {
	unit, err := ensureXCStringsObjectField(loc, "stringUnit")
	if err != nil {
		return err
	}
	if state, ok := unit["state"].(string); !ok || strings.TrimSpace(state) == "" || strings.TrimSpace(state) == "new" || strings.TrimSpace(state) == "needs_review" {
		unit["state"] = "translated"
	}
	unit["value"] = value
	return nil
}

func xcstringsObjectChildOrNil(parent map[string]any, key string) map[string]any {
	if parent == nil {
		return nil
	}
	child, _ := parent[key].(map[string]any)
	return child
}

func cloneXCStringsSkeleton(value any) any {
	switch typed := value.(type) {
	case map[string]any:
		out := make(map[string]any, len(typed))
		for key, child := range typed {
			if key == "stringUnit" {
				out[key] = cloneXCStringsStringUnitSkeleton(child)
				continue
			}
			out[key] = cloneXCStringsSkeleton(child)
		}
		return out
	case []any:
		out := make([]any, len(typed))
		for i := range typed {
			out[i] = cloneXCStringsSkeleton(typed[i])
		}
		return out
	default:
		return typed
	}
}

func cloneXCStringsStringUnitSkeleton(value any) any {
	unit, ok := value.(map[string]any)
	if !ok {
		return value
	}
	out := make(map[string]any, len(unit))
	for key, child := range unit {
		if key == "value" {
			out[key] = ""
			continue
		}
		if key == "state" {
			out[key] = "new"
			continue
		}
		out[key] = cloneXCStringsSkeleton(child)
	}
	return out
}

func cloneXCStringsJSONValue(value any) any {
	switch typed := value.(type) {
	case map[string]any:
		out := make(map[string]any, len(typed))
		for key, child := range typed {
			out[key] = cloneXCStringsJSONValue(child)
		}
		return out
	case []any:
		out := make([]any, len(typed))
		for i := range typed {
			out[i] = cloneXCStringsJSONValue(typed[i])
		}
		return out
	default:
		return typed
	}
}
