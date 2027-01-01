# Discussing jobs

What people write to each other on a job. Everyone who may open the job's page reads and writes it, a
vendor included. What only managers may know goes in `JobManagerNote` (`../editing-jobs`).

- `job-comments.tsx`: `JobComments`, the comments of a job and the box to write one
- `job-comment-thread.tsx`: `JobCommentThreadRow`, a comment with its replies
- `job-comment-box.tsx`: `NewJobComment` and `JobCommentReply`, the boxes to write in
- `job-comment.ts`: the types, and `groupJobComments`, which makes threads of a list

```tsx
<JobComments jobId={job.id} comments={comments} actions={actions} showReaders />
```

The package doesn't load or save anything. In the app, `WorkspaceJobComments` does.
