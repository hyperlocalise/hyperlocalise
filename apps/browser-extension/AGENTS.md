# Browser Extension Agent Instructions

- Uses [Vite+](https://vite.plus) (`vp`): `vp install`, `vp check --fix`, `vp test`, `vp run build`. Import test utilities from `vite-plus/test`.
- Read [README.md](./README.md) first. Its privacy rules are requirements.
- `internal/previewcapture/page-capture.mjs` is shared with the CLI. A change there changes CI captures too.
- `src/capture/` runs in people's websites: change nothing on the page that you do not put back, and use no dependencies.
- A translation goes on a page as the data of a text node, never as HTML.
- Preact 11 does not add `px` to numbers in `style`.
- Before you finish, run `vp check --fix`, `vp test`, and `vp run build:dev && vp run verify:chromium`.
