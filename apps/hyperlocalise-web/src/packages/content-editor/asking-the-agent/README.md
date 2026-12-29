# asking-the-agent

Asking the agent to change the words of an image or a video, beside the picture.

- `ask-agent.tsx`: the line under the words, in the same place for images and videos, with what the
  agent said
- `agent-word-change.tsx`: under a text the agent changed, its old and new words with Keep and Undo
- `use-agent-words.ts`: takes new words in, and keeps, undoes or uses them
- `word-changes.ts`: the rules, and `PictureAgent`, which is what the app has to give

The agent only suggests. Its words go in the draft, and the person saves and updates the picture. A
text that the person changed while the agent worked stays theirs: the new words are offered with Use
and Dismiss.

The app side is `components/content-editor/file-view/use-picture-agent.ts`: it talks to the chat at the
bottom of the page, so the conversation goes on there with "Open chat".
