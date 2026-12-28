# Commenting

Write a comment and show one, on a string, a file or a query.

- `comment-composer.tsx`: `CommentComposer`, the box to write a comment or a reply, or to change one
- `long-thread.tsx`: `LongThread`, the comments of a thread, with the middle of a long one left out
- `comment-text.tsx`: `CommentText`, what a comment says, with its mentions and pictures

Both stand inside `Comment`, `CommentThread` and `CommentReply` from `components/ui/comment.tsx`,
which draw the pictures, the names and the line that joins a thread.
