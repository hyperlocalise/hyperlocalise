# Preview bundle fixtures

Each folder is the content of one `.hlpreview.zip`. Zip a folder's contents, not the folder itself:

```sh
(cd valid/storybook-button && zip -r -X ../../storybook-button.hlpreview.zip .)
```

`previewbundle_test.go` zips every folder and checks the result.

## Valid

| Folder | Shows |
| --- | --- |
| `valid/storybook-button` | A Storybook story capture. It keeps a stylesheet, nested images, `srcset` and a fallback screenshot. The sanitizer removes its scripts, its `onclick` handler, a link to another page, an icon link and the font stylesheet and `@import` from other hosts. |
| `valid/hand-authored-pricing` | A page written by hand, right to left, with an inline `<style>`, a local font and an inline `style` attribute. It goes through the same code as the Storybook capture. |

## Invalid

| Folder | Problem code |
| --- | --- |
| `invalid/missing-node` | `node_missing`: a node in the manifest has no element with its `data-hl-node`. |
| `invalid/duplicate-node` | `node_duplicate`: two elements carry the same node ID. |
| `invalid/missing-resource` | `resource_missing`: the stylesheet loads an image that is not in the archive. |
| `invalid/resource-outside-bundle` | `resource_outside_bundle`: an image URL climbs out of the bundle with `..`. |
| `invalid/unsupported-file` | `file_type_unsupported`: an SVG file, which can carry scripts. |
| `invalid/image-type-mismatch` | `content_type_mismatch`: a `.png` file that is not an image. |
| `invalid/nested-root` | `nested_root`: the files sit in a folder instead of at the archive root. |
| `invalid/unsupported-version` | `version_unsupported`: manifest version 2. |
| `invalid/invalid-manifest` | `manifest_invalid`: an unknown text direction. |
| `invalid/digest-mismatch` | `digest_mismatch`: the manifest's digest does not match the content. |

Archive-level attacks such as path traversal, symbolic links, oversized entries and zip bombs cannot be stored as folders. The tests build them in code.
