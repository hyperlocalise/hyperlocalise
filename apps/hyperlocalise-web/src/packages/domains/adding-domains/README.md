# Adding domains

Linking a domain in four steps: its name, proof that people own it, the markets to research, and the
project it belongs to. The same dialog edits only the markets with `mode="edit"`.

- `add-domain-dialog.tsx`: `AddDomainDialog`
- `linked-domain.ts`: `LinkedDomain`, and `AddDomainApi`, the requests that the app sends
- `adding-domains.fixture.ts`: a domain and requests that answer, for stories and tests

`store/` holds the steps (`AddDomainStore`) and the requests between them (`AddDomainController`). When
a request fails, the dialog shows the message of the error. The app's version is
`WorkspaceAddDomainDialog`.
