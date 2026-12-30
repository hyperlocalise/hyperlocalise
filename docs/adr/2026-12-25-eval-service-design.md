# Eval service

## Status

Accepted, behind the workspace flag `workspace-evals` (off by default).

## Context

We want to know whether another model, another prompt or, later, a model tuned on a customer's translations is better than what file translation jobs use today. `hl eval` cannot tell: it runs on one computer, uses a prompt of its own, and keeps no history. An automatic score such as BLEU mostly rewards wording close to one reference.

## Decision

A run compares two versions on a test set and says whether the second is better.

- A **test set** is a random sample of a project's translations that a person approved, each source text once, 300 by default. It is a copy, so later edits do not change old results. It keeps AI drafts that a person approved without a change, and remembers that they are drafts: without them it would hold only the strings that the drafts' model got wrong.
- A **version** is a model with its prompt settings: another base prompt, extra instructions, and how many similar approved translations go with each string. It never changes.
- Both versions translate every string through `internal/filetranslation/chunktranslate`, the code of file translation jobs, with the project's context, glossary and guidelines. An eval therefore measures what a job would do. The run records a fingerprint of the prompt's text.

A pair of answers is decided in this order:

1. The checks of file jobs: format, placeholders, glossary. If only one answer passes, it wins. If neither does, it is a tie.
2. Two identical answers are a tie.
3. A third model picks the better one without knowing which version wrote it. It is asked twice, each version shown first once. Unless both answers name the same version, it is a tie. The judge must come from another provider than both versions, because models tend to prefer their own family's wording. It sees the approved translation as the customer's preferred wording, unless that is an AI draft nobody changed, which only shows how the draft's model writes. A draft that a person edited is shown, although it still leans towards its model. It also gets the glossary terms of the string, the guidelines and the project's context, the same as the versions, but not a version's own instructions, which would give the version away. With its pick it says what the losing translation got wrong: a kind (meaning, terminology, style, fluency or formatting) and one English sentence. The reason is shown with the string and never on the blind page.

The candidate is **better** when its share of the pairs with a winner is one that chance rarely gives (95%, for example 56% of 300), and it breaks no more checks than the baseline. A run with fewer than 30 winners, or with more than 10% of its strings not compared, gives no result.

People check the judge. They see pairs in a hidden, changing order and choose. After 50 choices, a judge that agrees with them less than 70% of the time is marked as not trusted. An eval with fewer than 63 judged winners needs choices on 80% of them, and at least 20, because people find some pairs equal and those don't count.

The result also shows the **editing effort**: how much of the text a translator would have had to change to get to the approved translations, on strings whose approved text a person wrote or changed. The **cost** of 1,000 words comes from what the workspace's last jobs on each model were charged. A model the workspace hasn't used has no cost, because customer prices aren't in this repository.

### The work

go-svc has the web app's API (`/v1/orgs/{organizationSlug}/evals`), the public API has `/v1/evals` for API keys with `evals:read` or `evals:write`, and both write runs through `internal/evals`. `apps/eval-lambda` does the work, fed by one SQS queue:

- A `prepare` message reads the project's part of the prompt and splits the test set into chunks of 20 strings.
- A `chunk` message translates, checks and judges its strings. What was answered is saved even if something is missing, and the next delivery asks only for the rest. The chunk that settles last writes the result in the same transaction.
- An EventBridge schedule invokes the same function to send lost chunks again and to end stuck runs.

It is one function rather than one per step, as file translation has. The steps need the same secrets and access, runs are few, and the deployment role's policy has room for one more function.

### Limits

- Before each model call the run's row is counted up, only while the run is running and below its call limit, and the AI switch is read. Cancelling, the limit and switching AI off therefore work at the next call.
- Memory entries for any string of the test set never appear among the examples, also when they differ only in case or spacing. They hold the answers.
- A workspace has at most three runs at once. An eval of several languages is a batch (`eval_batches`): one run per language, so each language keeps its own test set, result and blind review. Runs beyond the three wait with `started_at` empty, and start when another run ends; the schedule starts any that were missed. At most 20 runs may be open. A language with too few approved strings is left out and named, and the others go on. The public API starts one language at a time.
- Only admins and localization managers use evals, because a test set shows text of any project. People who can approve the translations of a run's language in its project can also open its blind review, through a link, and nothing else of the run.
- Logs carry ids, codes and counts, never text.

## Consequences

- Runs cost real model calls: four per string at least. The API gives the number of calls, not their price. Runs are not billed to the customer yet.
- Glossary terms and guidelines may have been written with the test strings in mind. Both versions get the same, so the comparison stays fair, but absolute numbers may look better than on new text.
- A file's own placeholder patterns and import settings are not used, only the project's.
- File jobs in the Lambda pipeline send up to three examples when the project's **Show AI your past translations** setting is on (`projecttm.SimilarTranslations`, the same search). It is off by default. An eval of a version with three examples shows whether to turn it on for a project.
- Models of the AI Gateway can be compared, and the translation engines a workspace can use: Lara, and DeepL and Google Translate on its own key. The worker holds no engine keys. It sends an engine's strings to the web app's `/api/internal/iris/ai-engine-action`, which reads the key and calls the engine. A run whose engine has no key or doesn't know the language fails before any model call. Engines take the text alone, so the dialog offers them only when models are compared, and a result with one shows no cost. Tuned models on Bedrock need the provider added to the worker.
- An eval compares either two models with the same prompt, or two prompts (with their instructions and examples) on the same model. The dialog never lets both differ, so that a result has one cause. The API takes any two versions.
- What wins can be used. A model becomes the one of its language. A prompt puts its instructions into the project's style guide, marked for the language that was compared, and turns examples on or off for the project. The dialog therefore offers only what file translation can do: instructions, and none or 3 examples. A base prompt in place of ours is left to the API, because ours protects placeholders and glossary terms and file translation keeps it.
- The pages are in `src/packages/ai/comparing-versions` of the web app, at `/org/{slug}/evals`, and people reach them from AI Engine. Blind review has a page of its own that never shows the versions or the result.
