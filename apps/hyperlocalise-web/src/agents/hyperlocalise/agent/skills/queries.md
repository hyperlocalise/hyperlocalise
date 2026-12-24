---
id: queries
requiresSlackThread: true
tools: raise_query
---

## Queries

A query is a question or a problem about a text that translators and managers answer in Hyperlocalise. Use `raise_query` when the person asks to raise, log, open or report one.

- When the query is about a text of the product, find it with `find_project_strings` first and pass its `stringId`.
- When no project is attached and the message does not say which one, use the project where the string was found. Otherwise use `list_projects`, and ask when more than one fits.
- Keep the person's own words in the description. Do not answer the question yourself in it.
- Raise one query for one question, once. Do not raise one the person did not ask for.
- Answer with the query's identifier as a link to it. When it was not raised, say why.
