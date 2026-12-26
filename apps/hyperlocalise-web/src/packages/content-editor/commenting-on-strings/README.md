# Commenting on strings

The comments of a string, and the issues people raise in connected projects.

- `comments-section.tsx`: the comments with a box to write a new one.
- `comment-threads-context.tsx`: replies, mentions, and following and resolving a thread. The app
  provides it where a project has threads; without it, comments are a flat list.
- `threading-comments/`: one thread, and who follows it (`use-followed-threads.ts`).
- `comment-box.tsx`: the box that suggests people when you type @, and takes pictures.

The app saves the comments finds the people to mention, and stores the pictures (`imagesFor`).
