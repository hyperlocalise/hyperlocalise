# Commenting on strings

The comments of a string, and the issues people raise in connected projects.

- `comments-section.tsx`: the comments with a box to write a new one.
- `comment-threads-context.tsx`: replies, mentions, and following and resolving a thread. The app
  provides it where a project has threads; without it, comments are a flat list.
- `threading-comments/`: one thread, its comments with the menu to change and delete them, and who follows it (`use-followed-threads.ts`).

The app saves, changes and deletes the comments (`changing`), finds the people to mention, and stores the pictures (`imagesFor`).
