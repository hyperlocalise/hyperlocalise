# Downloading files

Choosing what to download: which files, in which language or pseudo-locale, and which of their strings.

- `download-translations-dialog.tsx`: `DownloadTranslationsDialog`. `onDownload` gets a
  `TranslationDownload` with what people chose

The app makes the download, one file or a zip. When the zip lacks some files, it passes them as
`incompleteZip`, and the dialog stays open to name them. `deliveryNeeds` says what a string needs before
the project delivers it. People then can't ask for the rest, because the server leaves it out anyway.
