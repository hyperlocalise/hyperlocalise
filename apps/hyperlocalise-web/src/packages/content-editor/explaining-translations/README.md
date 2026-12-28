# Explaining translations

Who or what wrote a string's translation, and why it reads as it does.

- `how-translated.tsx`: `HowTranslated`, the side panel: the writer, what to check, and the glossary
  terms, TM matches and context AI was given. `how-translated-skeleton.tsx` stands in while it loads.
- `ai-mark.tsx`: `AiMark`, the unicorn under a row's match %. It adds no height to the row.

There is no confidence score from AI: none is recorded, and models judge themselves poorly. The panel
shows facts instead, and the QA scan's estimate where there is one. The app loads all of it.
