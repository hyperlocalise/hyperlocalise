package segmentvalidate

import (
	"fmt"
	"regexp"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/pluralrules"
)

// Game engines write plurals and other choices in their own syntax, which is not ICU:
//
//   - Unity Smart Strings: {0:plural:{} item|{} items}, {gender:choose(male|female):He|She},
//     {price:N2};
//   - Unreal text formats: {Count}|plural(one=item,other=items), {Name}|gender(le,la).
//
// The ICU parser reads the first as an error and the second as plain text. The checks below
// read them, and give the ICU checks the message without them.

// gameArgument is one {…} of a message with what the engine does with it.
type gameArgument struct {
	start, end int
	// name is the argument, such as Count, 0 or player.name; "" for {} inside a branch.
	name string
	// kind is "" for a plain or formatted argument, else plural, ordinal, choose, conditional,
	// list, or another Unity formatter or Unreal modifier.
	kind string
	// options are the values a Unity choose formatter compares with.
	options  string
	branches []string
	unreal   bool
	// formatted is set when there is more than the name in braces.
	formatted bool
}

var (
	gameArgumentName = regexp.MustCompile(`^[\pL_0-9][\pL_0-9.\-\[\]?]*$`)
	unityFormatter   = regexp.MustCompile(`^([a-z]+)(?:\(([^()]*)\))?(?::|$)`)
	unityAlignment   = regexp.MustCompile(`^\s*-?[0-9]+\s*$`)
	unrealModifier   = regexp.MustCompile(`^\|(plural|ordinal|gender|hpp)\(`)
)

// unityFormatterKinds maps the names and short names of the formatters whose text is
// translated. Others, such as time, only change how a value is written.
var unityFormatterKinds = map[string]string{
	"plural": "plural", "p": "plural",
	"choose": "choose", "c": "choose",
	"conditional": "conditional", "cond": "conditional",
	"list": "list", "l": "list",
	"ismatch": "ismatch", "isnull": "isnull",
}

var unrealPluralForms = []string{"zero", "one", "two", "few", "many", "other"}

// parseGameArguments returns the arguments of text outside each other. ok is false when a
// brace or a modifier's bracket has no end.
func parseGameArguments(text string) (arguments []gameArgument, ok bool) {
	for i := 0; i < len(text); {
		switch {
		case text[i] == '\\':
			i += 2
			continue
		case text[i] == '}':
			return nil, false
		case text[i] != '{':
			i++
			continue
		}
		end := closingBracket(text, i, '{', '}')
		if end < 0 {
			return nil, false
		}
		argument, readable := parseGameArgument(text[i+1 : end])
		argument.start, argument.end = i, end+1
		if readable {
			if match := unrealModifier.FindStringSubmatchIndex(text[end+1:]); match != nil {
				open := end + match[1]
				closing := closingBracket(text, open, '(', ')')
				if closing < 0 {
					return nil, false
				}
				argument.kind = text[end+1+match[2] : end+1+match[3]]
				argument.branches = splitTopLevel(text[open+1:closing], ',')
				argument.unreal, argument.formatted = true, true
				argument.end = closing + 1
			}
			arguments = append(arguments, argument)
		}
		i = argument.end
	}
	return arguments, true
}

// parseGameArgument reads what is between two braces. ok is false for text in another syntax,
// such as an ICU plural or a mustache variable.
func parseGameArgument(body string) (argument gameArgument, ok bool) {
	head, format, hasFormat := strings.Cut(body, ":")
	name, alignment, hasAlignment := strings.Cut(head, ",")
	name = strings.TrimSpace(name)
	if (name != "" && !gameArgumentName.MatchString(name)) || (hasAlignment && !unityAlignment.MatchString(alignment)) {
		return gameArgument{}, false
	}
	argument = gameArgument{name: name, formatted: hasFormat || hasAlignment}
	if !hasFormat {
		return argument, true
	}
	if format == "" || format[0] == ' ' {
		// Prose in braces, such as {note: optional}.
		return gameArgument{}, false
	}
	if match := unityFormatter.FindStringSubmatchIndex(format); match != nil {
		if kind := unityFormatterKinds[format[match[2]:match[3]]]; kind != "" && match[1] > 0 && format[match[1]-1] == ':' {
			argument.kind = kind
			if match[4] >= 0 {
				argument.options = format[match[4]:match[5]]
			}
			argument.branches = splitTopLevel(format[match[1]:], '|')
			return argument, true
		}
	}
	if branches := splitTopLevel(format, '|'); len(branches) > 1 {
		// Without a name, Unity picks the plural formatter for a number.
		argument.kind, argument.branches = "plural", branches
	}
	return argument, true
}

// closingBracket returns the index of the bracket that closes the one at open, or -1. Unreal
// puts a modifier's text in double quotes when it holds a bracket or comma.
func closingBracket(text string, open int, left, right byte) int {
	depth := 0
	quoted := false
	for i := open; i < len(text); i++ {
		switch c := text[i]; {
		case c == '\\':
			i++
		case c == '"' && left == '(':
			quoted = !quoted
		case quoted:
		case c == left:
			depth++
		case c == right:
			depth--
			if depth == 0 {
				return i
			}
		}
	}
	return -1
}

func splitTopLevel(text string, separator byte) []string {
	var parts []string
	depth, start := 0, 0
	quoted := false
	for i := 0; i < len(text); i++ {
		switch c := text[i]; {
		case c == '\\':
			i++
		case c == '"' && separator == ',':
			quoted = !quoted
		case quoted:
		case c == '{' || c == '(':
			depth++
		case c == '}' || c == ')':
			depth--
		case c == separator && depth == 0:
			parts = append(parts, text[start:i])
			start = i + 1
		}
	}
	return append(parts, text[start:])
}

// usesGameSyntax reports whether message holds an argument only a game engine or .NET reads.
func usesGameSyntax(message string) bool {
	if !strings.Contains(message, "{") || (!strings.Contains(message, ":") && !strings.Contains(message, "}|")) {
		return false
	}
	arguments, ok := parseGameArguments(message)
	return ok && slices.ContainsFunc(arguments, func(argument gameArgument) bool { return argument.formatted })
}

func (a gameArgument) isPlural() bool { return a.kind == "plural" || a.kind == "ordinal" }

// addNames collects the arguments used in a's branches, at any depth, without a itself.
func (a gameArgument) addNames(names map[string]struct{}) {
	for _, branch := range a.branches {
		nested, _ := parseGameArguments(branch)
		for _, argument := range nested {
			if argument.name != "" && argument.name != a.name {
				names[argument.name] = struct{}{}
			}
			argument.addNames(names)
		}
	}
}

// gameChoice is what a translation must repeat of an argument that picks a text.
func (a gameArgument) choice() string {
	switch a.kind {
	case "choose":
		return fmt.Sprintf("{%s:choose(%s)} with %d texts", a.name, a.options, len(a.branches))
	case "conditional":
		return fmt.Sprintf("{%s:conditional} with %d texts", a.name, len(a.branches))
	case "list", "ismatch", "isnull":
		return fmt.Sprintf("{%s:%s}", a.name, a.kind)
	default:
		// Plural forms and genders differ between languages.
		return ""
	}
}

// validateGameMessageWithTokens checks a source in a game engine's syntax. handled is false
// when the source has none, and the message is left to the ICU checks.
func validateGameMessageWithTokens(format MessageFormat, source, translated string) (handled bool, err error) {
	if format != MessageFormatAuto || !usesGameSyntax(source) {
		return false, nil
	}
	sourceArguments, _ := parseGameArguments(source)
	targetArguments, ok := parseGameArguments(translated)
	if !ok {
		return true, fmt.Errorf(
			"translation invariant violation: invalid ICU/braces structure | %s",
			formatInvariantDebugContext(source, translated),
		)
	}
	for _, argument := range targetArguments {
		if !argument.unreal || !argument.isPlural() {
			continue
		}
		for _, form := range argument.branches {
			name, _, hasText := strings.Cut(form, "=")
			if !hasText || !slices.Contains(unrealPluralForms, strings.TrimSpace(name)) {
				return true, fmt.Errorf(
					"translation invariant violation: invalid ICU/braces structure: %q is not a plural form of {%s} | %s",
					strings.TrimSpace(name), argument.name, formatInvariantDebugContext(source, translated),
				)
			}
		}
	}

	if expected, got := gameChoices(sourceArguments), gameChoices(targetArguments); !slices.Equal(expected, got) {
		return true, fmt.Errorf(
			"translation invariant violation: ICU parity mismatch (expected %q, got %q) | %s",
			expected, got, formatInvariantDebugContext(source, translated),
		)
	}

	// How often a number, or an argument inside a branch, is written depends on the language's
	// forms, so those only have to be there. The ICU checks count all others.
	loose := map[string]struct{}{}
	for _, argument := range slices.Concat(sourceArguments, targetArguments) {
		if argument.kind != "" {
			loose[argument.name] = struct{}{}
		}
		argument.addNames(loose)
	}
	expected, got := looseNames(sourceArguments, loose), looseNames(targetArguments, loose)
	if !slices.Equal(expected, got) {
		return true, fmt.Errorf(
			"translation invariant violation: placeholder parity mismatch (expected %q, got %q) | %s",
			expected, got, formatInvariantDebugContext(source, translated),
		)
	}
	_, err = validateICUInvariantWithTokens(
		format, withoutGameSyntax(source, sourceArguments, loose), withoutGameSyntax(translated, targetArguments, loose),
	)
	return true, err
}

func gameChoices(arguments []gameArgument) []string {
	var out []string
	for _, argument := range arguments {
		if choice := argument.choice(); choice != "" {
			out = append(out, choice)
		}
	}
	slices.Sort(out)
	return out
}

// looseNames returns, sorted, which of loose the arguments use at any depth.
func looseNames(arguments []gameArgument, loose map[string]struct{}) []string {
	used := map[string]struct{}{}
	for _, argument := range arguments {
		used[argument.name] = struct{}{}
		argument.addNames(used)
	}
	var out []string
	for name := range used {
		if _, ok := loose[name]; ok {
			out = append(out, name)
		}
	}
	slices.Sort(out)
	return out
}

// withoutGameSyntax drops the loose arguments and writes the others as {name}.
func withoutGameSyntax(message string, arguments []gameArgument, loose map[string]struct{}) string {
	var out strings.Builder
	position := 0
	for _, argument := range arguments {
		out.WriteString(message[position:argument.start])
		position = argument.end
		if _, ok := loose[argument.name]; ok {
			continue
		}
		out.WriteString("{" + argument.name + "}")
	}
	out.WriteString(message[position:])
	return out.String()
}

// gamePluralCheck fails a translation that lost a plural its language needs, or an Unreal
// plural without one of the language's forms.
func gamePluralCheck(format MessageFormat, locale, source, target string) (Check, bool) {
	if format != MessageFormatAuto || !usesGameSyntax(source) {
		return Check{}, false
	}
	fail := func(message string, tokens []string) (Check, bool) {
		return Check{
			ID: "format-icu-missing-plural-case", Label: "Plural forms", Status: StatusFail,
			Message: message, Category: "icu", RelatedTokens: tokens,
		}, true
	}
	sourceArguments, _ := parseGameArguments(source)
	targetArguments, _ := parseGameArguments(target)
	for _, expected := range sourceArguments {
		if !expected.isPlural() {
			continue
		}
		pluralType := "plural"
		if expected.kind == "ordinal" {
			pluralType = "selectordinal"
		}
		if len(pluralrules.Categories(locale, pluralType)) == 0 {
			continue
		}
		index := slices.IndexFunc(targetArguments, func(argument gameArgument) bool {
			return argument.name == expected.name && argument.kind == expected.kind
		})
		if index < 0 || len(targetArguments[index].branches) < 2 {
			return fail(fmt.Sprintf("The source has plural forms for {%s}. Keep them and write the forms locale %s needs.", expected.name, locale), []string{expected.name})
		}
		if !targetArguments[index].unreal {
			continue
		}
		var forms []string
		for _, form := range targetArguments[index].branches {
			name, _, _ := strings.Cut(form, "=")
			forms = append(forms, strings.TrimSpace(name))
		}
		if cases := pluralrules.Missing(locale, pluralType, forms); len(cases) > 0 {
			return fail(MissingPluralMessage(locale, cases), cases)
		}
	}
	return Check{}, false
}
