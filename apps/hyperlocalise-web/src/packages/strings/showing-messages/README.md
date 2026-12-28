# Showing messages

A source text or a translation the way translators read it: placeholders and tags as chips, Markdown as
formatted text, and plural messages split into their forms.

- `message-text.tsx`: `MessageText`, a text with its placeholders and tags as chips. Use it wherever a
  source text or a translation is shown
- `over-limit-mark.tsx`: `OverLimitMark`, the letters after a character limit. `MessageText` and
  `ContentEditorMessagePreview` draw it with `overLimit`
- `changed-message-text.tsx`: `RevisionDiffText`, an old and a new text with the change marked
- `message-preview.tsx`: `ContentEditorMessagePreview`, the same with Markdown and Office formatting, and
  with terms or QA problems marked
- `hidden-characters.ts` and `hidden-character-marks.tsx`: finds and marks characters people can't see,
  such as non-breaking spaces. `ShowSpacesProvider` marks ordinary spaces and line breaks, too
- `message-chips.ts`: `messageChips`, which finds the chips in a text, and `unmatchedChips`, the ones
  another text lacks
- `message-format.ts`: `analyzeCatMessageFormat` and `compareCatMessageFormats`, which compare the
  placeholders of a source and its translation. `message-format-i18n.ts` has the words for each problem
- `unity-smart-string.ts`: the placeholders of a Unity Smart String, which is not ICU
- `plural-forms.ts`: splits an ICU plural into the forms a language needs, and puts it back together
- `term-ranges.ts`: where a glossary term is in a text
- `internal-markup.ts`, `markdown-markup.ts`, `markdown-display.ts`, `office-runs.ts`: the marks that
  importing a file leaves in its strings, and how they look

```tsx
<MessageText text="Hallo {name}" source="Hello {name}" messageFormat="icu" />
```

Nothing here loads or saves. Pass the file's `messageFormat` and `placeholderPatterns` where you have
them, or a placeholder of the file's own syntax stays plain text.
