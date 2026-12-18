# Message design

## Identify the grammar first

Check the parser or build configuration and a working call site. JSON is a container. Braces alone do not establish ICU support.

| Existing system | Follow its contract |
| --- | --- |
| ICU MessageFormat 1 | Use the patterns below when supported by the installed implementation. |
| gettext | Use the native singular/plural lookup with a numeric count, catalogue plural rules and context where needed. Preserve format specifiers. |
| Key variants | Use the library's count parameter, suffix conventions and locale resolver. Avoid constructing suffixes in application code. |
| Platform resources | Use native plural resources or string catalogue variations. Preserve positional arguments, types and translator comments. |
| Fluent or MessageFormat 2 | Follow existing selectors, markup and tooling in that dialect. MF1 examples below use different syntax. |

## Design the branches

Suppose the UI joins a count, a translated noun and “remaining”. A translator may need to change the verb as well as the noun. Give them the entire sentence.

```icu
{count, plural, =0 {No files remain} one {# file remains} other {# files remain}}
```

- Pass a numeric count. Keep the selector and displayed quantity consistent. In a plural branch, `#` formats the quantity with the locale's number rules.
- Use `=0` for an intentional special empty state. The grammatical category `zero` has locale-specific meaning. Likewise, `one` can match values beyond 1.
- Use `plural` for quantities and `selectordinal` for ranks. Ask the target runtime which categories apply. Let translators add or omit categories according to that locale. Always include `other` for MF1 plural, ordinal and select.
- Use `select` for stable application values. Keep the selector tokens unchanged in translation. Give unknown values a meaningful fallback. Avoid inferring gender from names.

```icu
{role, select, owner {{name} owns this workspace.} member {{name} belongs to this workspace.} other {{name} has access to this workspace.}}
```

Only use that fallback if every possible role has access. If several selectors interact, keep complete phrases inside branches and test their combinations. Avoid offsets unless the displayed quantity genuinely excludes participants.

```icu
{people, plural, offset:1 =1 {{host} joined alone.} one {{host} and one guest joined.} other {{host} and # guests joined.}}
```

Here `people` includes the host and must be at least 1. Exact matches use the original count. Category selection and `#` use the count minus the offset. Test 1, 2 and 3.

## Protect the message contract

- Use descriptive arguments such as `senderName` and `dueDate`. Keep their identifiers and expected types stable. A formatted date string cannot serve as a date argument to a formatter expecting an instant.
- Keep rich text inside the message with the runtime's supported tags or slots. Supply trusted components at render time. Keep user data in escaped arguments. Never evaluate user input as a message pattern.
- For literal syntax characters, test the actual parser's quoting rules. In common MF1 dialects, `'{name}'` displays literal braces and `''` represents a literal apostrophe. Prefer a typographic apostrophe in prose where appropriate. Check resource-file escaping separately.
- Compare parsed messages by reachable branch. A translator can reorder arguments, omit a redundant number in “one guest”, or repeat a name. Check for lost meaning, unknown arguments, broken tags and incompatible types before reporting a defect.

## Verify with real inputs

Compile with the project's parser. Render every changed exact match, selector value, fallback and relevant plural category. For Polish integer counts try 1, 2, 5, 12 and 22. Include fractions if the domain accepts them. Test names with apostrophes, braces and mixed scripts. Check the final rendered text and accessible name.

Further reading if needed — [ICU message formatting](https://unicode-org.github.io/icu/userguide/format_parse/messages/) and [CLDR plural rules](https://cldr.unicode.org/index/cldr-spec/plural-rules).
