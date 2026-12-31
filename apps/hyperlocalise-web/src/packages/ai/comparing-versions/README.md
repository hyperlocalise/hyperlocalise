# Comparing versions

Compare two versions of our AI translation, each a model with its prompt, on strings people have
approved. A run of such a comparison is an eval.

- `eval-list.tsx`: `EvalList`, every eval of the workspace, with its result
- `new-eval-dialog.tsx`: `NewEvalDialog`, which compares two models with one prompt, or two
  prompts on one model, on the strings that people pick. Translation engines, such as DeepL, take no
  prompt, so they are offered only among models
- `eval-report.tsx`: `EvalReport`, one eval: the result, what it rests on, and its progress
- `eval-languages.tsx`: `EvalLanguages`, the same two versions in several languages, with a result for
  each
- `eval-strings.tsx`: `EvalStrings`, the strings of an eval with both translations
- `blind-review.tsx`: `BlindReview`, where people pick the better translation without knowing which version wrote it
- `use-winning-model.tsx`: `UseWinningModel`, which makes the winning model the one of its language
- `use-winning-prompt.tsx`: `UseWinningPrompt`, which puts the instructions and examples of the winning
  prompt into the project. `winning-prompt.ts` knows what that changes
- `eval-badges.tsx`: `EvalBadge`, the result of an eval, or its status while there is none
- `eval.ts`: the types

`BlindReview` never takes the result or the names of the versions. Seeing either would sway the
choice, and the choices are what checks the AI judge.

The app loads the evals and starts them, and it knows which models there are. A failure is thrown by
`onStart`, `onCancel`, `onExport` or `onChoose` as an `Error` whose message is the reason, and the package shows
it.
