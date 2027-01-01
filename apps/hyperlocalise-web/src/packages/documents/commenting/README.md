# Commenting

Write a comment and show one, on a string, a file, a query or a job.

- `comment-composer.tsx`: `CommentComposer`, the box to write a comment or a reply, or to change one
- `comment-editor.tsx`: `CommentEditor`, the box in the place of a comment while its author changes it
- `long-thread.tsx`: `LongThread`, the comments of a thread, with the middle of a long one left out
- `use-comment-draft.ts`: `useCommentDraft`, which keeps what someone writes until it is sent
- `comment-text.tsx`: `CommentText`, what a comment says, with its mentions and pictures

Both stand inside `Comment`, `CommentThread` and `CommentReply` from `components/ui/comment.tsx`,
which draw the pictures, the names and the line that joins a thread.
