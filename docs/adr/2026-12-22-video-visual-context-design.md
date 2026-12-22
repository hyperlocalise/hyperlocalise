# Recorded walkthroughs as visual context

**Status:** Accepted

How MP4 recordings are uploaded, bound to strings and played with subtitle drafts (HL-1363), for the rendered translation preview pilot (HL-1236). Builds on [versioned visual context assets](2026-12-18-visual-context-assets-design.md) and [captures in the Screenshots library](2026-12-19-visual-context-library-captures-design.md).

## Context

A video was already an accepted asset type with `video_range` occurrences, but nothing checked the file, made a poster, showed it or let a person bind a string. A string can relate to a recording in two ways that must not be mixed up. Text recorded in the picture stays as it was recorded. A subtitle cue is drawn by the player and can follow the reviewer's draft.

## Decision

**Videos are captures like the others. go-svc checks the container and serves signed links; the browser makes the poster. Recorded text is an occurrence with a time range. Captions are a link from the capture to a subtitle file, never occurrences.**

### Upload

- MP4 only, at most 200 MB. WebM is no longer accepted. `asset.durationMs` is required and must agree with the file.
- Finalize reads the MP4's boxes in Go (`internal/mp4probe`), without decoding: a video track, a length and a codec browsers play. A refused file keeps its problems on the revision, as a refused bundle does, and the previous revision stays live.
- go-svc has no video decoder, so the uploader sends the poster with finalize: a base64 JPEG of at most 1 MB. It is optional. The library's upload draws a frame from the first second.
- A recording uploaded by hand is named by its file name and the start of its content hash. **Replace** keeps the capture's identity and needs the same picture size. A new recording without occurrences takes over the previous revision's ranges that still fit.

### Strings on screen

- A person marks a string from a start to an end time. It needs edit access and refuses a protected branch. A string can have several ranges.

### Captions

- A capture has at most one caption file (`caption_source_file_id`): an SRT or WebVTT file of the capture's branch. It belongs to the capture, so a new recording keeps it.
- Cue times come from the stored source file, read again on each request, and match strings by cue key (`srt.0001`), not by text. Two cues with the same text keep their own translation and time.
- When the file's times cannot be read, or the file is over 10 MB, captions are `unavailable` and the recording still plays.

### In the Content Editor

- The string lookup lists a video for a string recorded in it and for a string of its caption file (`captionSourcePath`). The player goes to the first range, else to the string's cue, and never starts by itself.
- **Recorded on screen** and **Caption** are separate rows. The first says that a translation does not change the recording.
- The current draft plays over the picture, with a source and an off choice. Other cues show their loaded or saved translation, or the source when there is none.
- The player stays mounted while the next string loads, so moving through a recording's strings does not load it again.
- Links expire. If the video fails to load, the player shows the poster and **Try again** asks for new links. The string stays editable.
- Full screen is turned off, because it would show the picture without the captions.

## Routes

All under `/v1/orgs/{slug}/projects/{projectId}/cat/visual-context/captures`.

- `POST …/revisions/{revisionId}/finalize`: accepts `poster`. `422 visual_context_video_invalid` lists the problems.
- `GET …/revisions/{revisionId}/video?targetLocale=`: signed links, ranges, cues and the branch's subtitle files.
- `POST …/revisions/{revisionId}/ranges` and `DELETE …/ranges/{rangeId}`: change the strings on screen.
- `PUT …/{captureId}/captions`: choose or remove the caption file.

## Not in this change

- Suggesting ranges from keyframes and OCR (HL-1367).
- Changing cue times, and exporting a video with captions in it.
- Cue position and styling. Captions show as plain text at the bottom.
- Iris does not show videos.
