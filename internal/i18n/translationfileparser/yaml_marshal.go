package translationfileparser

import (
	"bytes"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"gopkg.in/yaml.v3"
)

// MarshalYAML rewrites string leaves in a YAML locale template while keeping
// existing key order and comments carried by yaml.Node where possible. Output
// is re-encoded by yaml.v3 using the template's detected space indentation,
// falling back to 2 spaces when the template has no nested indentation.
func MarshalYAML(template []byte, values map[string]string) ([]byte, error) {
	return marshalYAML(template, values, nil, "", "")
}

// MarshalYAMLForLocale is MarshalYAML for a target locale. A Rails-style file, whose only
// top-level key names the source locale (en:, en-US:, en_US:), gets the target locale as that
// key, so fr.yml is not loaded as English. Values are matched to the source's keys, root
// included, before the rename. Other files are written as MarshalYAML writes them.
func MarshalYAMLForLocale(template []byte, values map[string]string, sourceLocale, targetLocale string) ([]byte, error) {
	return marshalYAML(template, values, nil, sourceLocale, targetLocale)
}

// MarshalYAMLWithPrune rewrites YAML string leaves and removes mapping string
// leaves that are not present in pruneKeys. Sequence entries are not pruned so
// indexes stay stable, matching JSON array writeback behavior. Output uses the
// same indentation detection as MarshalYAML.
func MarshalYAMLWithPrune(template []byte, values map[string]string, pruneKeys map[string]struct{}) ([]byte, error) {
	return marshalYAML(template, values, pruneKeys, "", "")
}

func marshalYAML(template []byte, values map[string]string, pruneKeys map[string]struct{}, sourceLocale, targetLocale string) ([]byte, error) {
	return keepTextLayout(template, func(plain []byte) ([]byte, error) {
		return marshalPlainYAML(plain, values, pruneKeys, sourceLocale, targetLocale)
	})
}

func marshalPlainYAML(template []byte, values map[string]string, pruneKeys map[string]struct{}, sourceLocale, targetLocale string) ([]byte, error) {
	var doc yaml.Node
	if len(bytes.TrimSpace(template)) == 0 {
		return nil, fmt.Errorf("yaml decode: empty YAML document")
	}
	if err := yaml.Unmarshal(template, &doc); err != nil {
		return nil, fmt.Errorf("yaml decode: %w", err)
	}

	root := yamlDocumentRoot(&doc)
	if root == nil || isYAMLNull(root) {
		return nil, fmt.Errorf("yaml root must be mapping, got null")
	}
	if root.Kind != yaml.MappingNode {
		return nil, fmt.Errorf("yaml root must be mapping, got %s", yamlNodeKindName(root.Kind))
	}
	if err := validateYAMLMarshalTemplate(root); err != nil {
		return nil, fmt.Errorf("yaml validate template: %w", err)
	}
	addYAMLPluralForms(root, "", values)
	if pruneKeys != nil {
		pruneYAMLMappingStringFields(root, "", pruneKeys)
	}
	if err := rewriteYAMLNode(root, "", values); err != nil {
		return nil, err
	}
	renameYAMLLocaleRoot(root, sourceLocale, targetLocale)
	restoreCharacters := hideAstralCharacters(&doc)

	var out bytes.Buffer
	encoder := yaml.NewEncoder(&out)
	encoder.SetIndent(detectYAMLIndent(template, 2))
	if err := encoder.Encode(&doc); err != nil {
		_ = encoder.Close()
		return nil, fmt.Errorf("yaml encode: %w", err)
	}
	if err := encoder.Close(); err != nil {
		return nil, fmt.Errorf("yaml encode: %w", err)
	}
	return restoreCharacters(out.Bytes()), nil
}

// hideAstralCharacters puts a private use character in place of each character outside the
// basic plane, such as an emoji: yaml.v3 writes those as \U0001F600 and quotes the text. It
// returns the function that puts them back in the encoded file. A file that itself uses nearly
// every private use character keeps the escapes.
func hideAstralCharacters(doc *yaml.Node) func([]byte) []byte {
	const firstPrivate, lastPrivate = '\uE000', '\uF8FF'
	astral := map[rune]struct{}{}
	taken := map[rune]struct{}{}
	visitYAMLTexts(doc, func(text *string) {
		for _, r := range *text {
			switch {
			case r > 0xFFFF:
				astral[r] = struct{}{}
			case r >= firstPrivate && r <= lastPrivate:
				taken[r] = struct{}{}
			}
		}
	})
	if len(astral) == 0 || len(astral)+len(taken) > lastPrivate-firstPrivate+1 {
		return func(out []byte) []byte { return out }
	}
	next := firstPrivate
	hide := make([]string, 0, len(astral)*2)
	show := make([]string, 0, len(astral)*2)
	for r := range astral {
		for {
			if _, ok := taken[next]; !ok {
				break
			}
			next++
		}
		hide = append(hide, string(r), string(next))
		show = append(show, string(next), string(r))
		next++
	}
	hider := strings.NewReplacer(hide...)
	visitYAMLTexts(doc, func(text *string) { *text = hider.Replace(*text) })
	shower := strings.NewReplacer(show...)
	return func(out []byte) []byte { return []byte(shower.Replace(string(out))) }
}

// visitYAMLTexts calls visit for every text the encoder writes from node: scalars and comments.
// An alias is written by its name, so the node it points at is visited only in its own place.
func visitYAMLTexts(node *yaml.Node, visit func(text *string)) {
	if node.Kind == yaml.ScalarNode {
		visit(&node.Value)
	}
	visit(&node.HeadComment)
	visit(&node.LineComment)
	visit(&node.FootComment)
	for _, child := range node.Content {
		visitYAMLTexts(child, visit)
	}
}

func validateYAMLMarshalTemplate(root *yaml.Node) error {
	// BOLT OPTIMIZATION: Hint capacity for the validation map based on the
	// mapping node's content size to reduce re-allocations.
	capacity := len(root.Content) / 2
	if capacity < 4 {
		capacity = 4
	}
	entries := make(map[string]string, capacity)
	return flattenYAMLNode(entries, nil, "", root, "")
}

func detectYAMLIndent(template []byte, fallback int) int {
	if fallback <= 0 {
		fallback = 2
	}

	minIndent := 0
	inBlockScalar := false
	blockIndent := 0

	// BOLT OPTIMIZATION: Avoid bytes.Split(template, []byte{'\n'}) to reduce allocations for large files.
	s := template
	for len(s) > 0 {
		idx := bytes.IndexByte(s, '\n')
		var line []byte
		if idx < 0 {
			line = s
			s = nil
		} else {
			line = s[:idx]
			s = s[idx+1:]
		}

		trimmed := bytes.TrimSpace(line)
		if len(trimmed) == 0 {
			continue
		}

		indent := 0
		for indent < len(line) && line[indent] == ' ' {
			indent++
		}

		if inBlockScalar {
			if indent > blockIndent {
				continue
			}
			inBlockScalar = false
		}

		if bytes.HasPrefix(trimmed, []byte("#")) {
			continue
		}

		// Skip lines that are unlikely to be YAML mapping keys, such as
		// plain scalar continuation lines.
		if !bytes.Contains(trimmed, []byte(": ")) && !bytes.HasSuffix(trimmed, []byte(":")) &&
			!bytes.HasPrefix(trimmed, []byte("- ")) && !bytes.Equal(trimmed, []byte("-")) {
			continue
		}

		trimmed = bytes.TrimRight(trimmed, " \t")
		if isYAMLBlockScalarLine(trimmed) {
			inBlockScalar = true
			blockIndent = indent
		}

		if indent == 0 {
			continue
		}
		if minIndent == 0 || indent < minIndent {
			minIndent = indent
		}
	}
	if minIndent > 0 {
		return minIndent
	}
	return fallback
}

func isYAMLBlockScalarLine(line []byte) bool {
	separator := bytes.LastIndex(line, []byte(": "))
	if separator == -1 {
		return false
	}

	indicator := line[separator+2:]
	stripped := bytes.TrimRight(indicator, "-+0123456789")
	return bytes.Equal(stripped, []byte("|")) || bytes.Equal(stripped, []byte(">"))
}

func pruneYAMLMappingStringFields(node *yaml.Node, prefix string, allowed map[string]struct{}) bool {
	if node.Kind != yaml.MappingNode {
		return true
	}

	pruned := node.Content[:0]
	for i := 0; i+1 < len(node.Content); i += 2 {
		keyNode := node.Content[i]
		valueNode := node.Content[i+1]
		key, err := yamlMappingKey(keyNode, prefix)
		if err != nil {
			pruned = append(pruned, keyNode, valueNode)
			continue
		}
		nextKey := key
		if prefix != "" {
			nextKey = prefix + "." + key
		}

		keep := true
		switch valueNode.Kind {
		case yaml.ScalarNode:
			if valueNode.Tag == "!!str" {
				_, keep = allowed[nextKey]
			}
		case yaml.MappingNode:
			keep = pruneYAMLMappingStringFields(valueNode, nextKey, allowed)
		case yaml.SequenceNode:
			// Keep sequence-valued keys as a whole; pruning individual entries
			// would shift indexes and make subsequent writes unstable.
			keep = true
		}
		if keep {
			pruned = append(pruned, keyNode, valueNode)
		}
	}
	node.Content = pruned
	return len(node.Content) > 0
}

func rewriteYAMLNode(node *yaml.Node, prefix string, values map[string]string) error {
	switch node.Kind {
	case yaml.MappingNode:
		return rewriteYAMLMapping(node, prefix, values)
	case yaml.SequenceNode:
		return rewriteYAMLSequence(node, prefix, values)
	case yaml.ScalarNode:
		if node.Tag != "!!str" {
			return fmt.Errorf("yaml key %q must be string, sequence, or mapping, got %s", prefix, yamlNodeTagName(node))
		}
		if replacement, ok := values[prefix]; ok {
			node.Value = replacement
		}
		return nil
	case yaml.AliasNode:
		return fmt.Errorf("yaml key %q uses alias/anchor, which is not supported for locale files", prefix)
	default:
		return fmt.Errorf("yaml key %q must be string, sequence, or mapping, got %s", prefix, yamlNodeKindName(node.Kind))
	}
}

func rewriteYAMLMapping(node *yaml.Node, prefix string, values map[string]string) error {
	for i := 0; i+1 < len(node.Content); i += 2 {
		key, err := yamlMappingKey(node.Content[i], prefix)
		if err != nil {
			return err
		}
		nextKey := key
		if prefix != "" {
			nextKey = prefix + "." + key
		}
		if err := rewriteYAMLNode(node.Content[i+1], nextKey, values); err != nil {
			return err
		}
	}
	return nil
}

func rewriteYAMLSequence(node *yaml.Node, prefix string, values map[string]string) error {
	if prefix == "" {
		return fmt.Errorf("yaml root must be mapping, got sequence")
	}
	for idx, item := range node.Content {
		// BOLT OPTIMIZATION: Use string concatenation and strconv.Itoa instead of fmt.Sprintf
		// to reduce allocation and formatting overhead in recursive rewriting.
		nextKey := prefix + "[" + strconv.Itoa(idx) + "]"
		if err := rewriteYAMLNode(item, nextKey, values); err != nil {
			return err
		}
	}
	return nil
}

// addYAMLPluralForms adds the plural forms values translates but a Rails-style plural lacks, such
// as few: for a Polish file written from an English one. Forms go in CLDR order, written the way
// the plural's other: is.
func addYAMLPluralForms(node *yaml.Node, prefix string, values map[string]string) {
	switch node.Kind {
	case yaml.MappingNode:
		if present, other := yamlPluralForms(node); other != nil {
			missing := targetOnlyPluralCategories(present, func(category string) bool {
				_, ok := values[prefix+"."+category]
				return ok
			})
			for _, category := range missing {
				insertYAMLPluralForm(node, category, other.Style)
			}
			return
		}
		for i := 0; i+1 < len(node.Content); i += 2 {
			key, err := yamlMappingKey(node.Content[i], prefix)
			if err != nil {
				continue
			}
			if prefix != "" {
				key = prefix + "." + key
			}
			addYAMLPluralForms(node.Content[i+1], key, values)
		}
	case yaml.SequenceNode:
		for idx, item := range node.Content {
			addYAMLPluralForms(item, prefix+"["+strconv.Itoa(idx)+"]", values)
		}
	}
}

// yamlPluralForms returns the plural categories of a mapping that has only those as keys, each
// with a string, and its other: value. The value is nil when the mapping is not a plural: YAML
// does not mark them, so one needs other: and at least one more form, as ingest requires
// (withYamlPluralForms in the web app).
func yamlPluralForms(node *yaml.Node) (map[string]struct{}, *yaml.Node) {
	present := make(map[string]struct{}, len(node.Content)/2)
	var other *yaml.Node
	for i := 0; i+1 < len(node.Content); i += 2 {
		keyNode, valueNode := node.Content[i], node.Content[i+1]
		if keyNode.Kind != yaml.ScalarNode || !isPluralCategory(keyNode.Value) ||
			valueNode.Kind != yaml.ScalarNode || valueNode.Tag != "!!str" {
			return nil, nil
		}
		present[keyNode.Value] = struct{}{}
		if keyNode.Value == pluralCategoryOther {
			other = valueNode
		}
	}
	if len(present) < 2 {
		return nil, nil
	}
	return present, other
}

// insertYAMLPluralForm puts an empty category before the first form that follows it in CLDR
// order; rewriteYAMLNode then writes its text.
func insertYAMLPluralForm(node *yaml.Node, category string, style yaml.Style) {
	order := slices.Index(pluralCategoryOrder, category)
	at := len(node.Content)
	for i := 0; i+1 < len(node.Content); i += 2 {
		if slices.Index(pluralCategoryOrder, node.Content[i].Value) > order {
			at = i
			break
		}
	}
	node.Content = slices.Insert(
		node.Content, at,
		&yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: category},
		&yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Style: style},
	)
}

// renameYAMLLocaleRoot sets the target locale as the top-level key of a mapping whose only key
// names the source locale, keeping that key's spelling of the separator (en_US: gives fr_FR:).
func renameYAMLLocaleRoot(root *yaml.Node, sourceLocale, targetLocale string) {
	targetLocale = strings.TrimSpace(targetLocale)
	if targetLocale == "" || len(root.Content) != 2 {
		return
	}
	keyNode := root.Content[0]
	if keyNode.Kind != yaml.ScalarNode || root.Content[1].Kind != yaml.MappingNode {
		return
	}
	if !yamlRootNamesLocale(keyNode.Value, sourceLocale) {
		return
	}
	target := targetLocale
	if strings.Contains(keyNode.Value, "_") {
		target = strings.ReplaceAll(target, "-", "_")
	} else {
		target = strings.ReplaceAll(target, "_", "-")
	}
	keyNode.Value = target
}

// yamlRootNamesLocale reports whether a top-level YAML key is the source locale, or its language
// alone (en: for en-US), compared without case and with _ and - alike.
func yamlRootNamesLocale(key, sourceLocale string) bool {
	normalize := func(value string) string {
		return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(value), "_", "-"))
	}
	key = normalize(key)
	locale := normalize(sourceLocale)
	if key == "" || locale == "" {
		return false
	}
	if key == locale {
		return true
	}
	language, _, _ := strings.Cut(locale, "-")
	return key == language
}
