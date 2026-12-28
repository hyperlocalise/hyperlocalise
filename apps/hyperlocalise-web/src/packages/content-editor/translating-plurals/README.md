# Translating plurals

A plural string with a field for each form its language needs, such as one, few, many and other.

- `plural-forms-gate.tsx`: the forms of one ICU plural message, condensed for a row or stacked for a
  panel. It shows `renderRaw` when the message is not a lone plural, or when somebody picks ICU.
- `plural-source-forms.tsx`: the source text of each form, for the source cell of a row.
- `key-plural-forms.tsx`: the same for files with a key for each form, such as Android and gettext.
  Each form is its own string there, with its own status.
- `plural-rows.ts`: joins the strings of one key-per-form plural into one row, and approves them.
- `plural-form-field.ts`: marks the fields, so a table cell lets Tab move between them and the
  shortcuts for memory matches work in them.
- `plural-forms.messages.ts`: the texts.

`showing-forms/` has the lines, cards, limits and checks that these share.
