# Dictating translations

A translator speaks a translation, and the text goes into the field where they would type it.

- `dictate-button.tsx`: starts and stops a dictation, and says what went wrong under the string.
- `dictation.ts`: turns a recording into text. The app gives it, or null where dictation is off.
- `record-speech.ts`: records the microphone as 16-bit mono WAV at 16 kHz, the only kind the server takes.
- `spoken-text.ts`: fits what was heard into the translation: spaces around it, and no full stop the
  source doesn't have.

The recording is sent once and kept nowhere. Nothing is saved until the translator saves or approves.

Not for plural forms, images and videos, the table of all languages, or strings that show several
different translations.
