# Editing jobs

The details of a job that people change on its page.

- `job-detail-editable-title.tsx`: `JobDetailEditableTitle`, the title, which people type straight into
- `job-description-field.tsx`: `JobDescriptionField`, what the job is about, which people edit in place
- `job-manager-note.tsx`: `JobManagerNote`, a note on the job that only managers see, with who wrote it
- `job-readers-label.tsx`: `JobReadersLabel`, who reads a section, beside its title
- `job-due-date-input.tsx`: `JobDueDateInput`, the due date, which opens a calendar
- `job-urgent-field.tsx`: `JobUrgentField`, whether the job, or one file of it, is urgent
- `job-comes-after-field.tsx`: `JobComesAfterField`, the task this one comes after, and a list to pick it from
- `job-assignees-field.tsx`: `JobAssigneesField`, the people a job in a connected TMS is given to
- `job-assignee-overflow-label.tsx`: `JobAssigneeOverflowLabel`, the first of several names and how many more

```tsx
<JobUrgentField urgent={job.urgent} onUrgentChange={(urgent) => save({ urgent })} />
```

The package doesn't save. The app does, in `WorkspaceJobManagerNote`, `WorkspaceJobUrgentField`, `WorkspaceJobComesAfterField`,
`CrowdinJobAssigneesField` and the due date fields for its own jobs and for Crowdin's.
