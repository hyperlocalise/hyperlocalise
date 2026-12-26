# Commenting on strings

The comments of a string, and the issues people raise in connected projects.

- `comments-section.tsx`: the comments with a box to write a new one.
- `comment-threads-context.tsx`: replies, mentions, and resolving a thread. The app provides it where a
  project has threads; without it, comments are a flat list.
- `comment-box.tsx`: the box that suggests people when you type @.

The app saves the comments and finds the people to mention.
