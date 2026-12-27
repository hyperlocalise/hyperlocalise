# Following uploads

Uploads go on after their page was left. This shows them in the app's header.

- `followed-uploads-store.ts`: `FollowedUploadsStore`, the uploads and which of them have lost their page
- `uploads-sign.tsx`: `UploadsSign`, the outline and percent in the header, with a card that lists the files

The page starts an upload, says what happens to each file and when it ended. An upload shows only
while its page is away. One that went well leaves by itself after six seconds, and one with a failed
file stays until the person clears it. The app side is `components/app-shell/uploads`.
