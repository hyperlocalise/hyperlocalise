# Generating files

`ContentEditorFileGenerateDialog` asks for instructions before AI writes a translated file.

The app does the work in `onSubmit`. When it rejects, the dialog stays open and says why.
`describeRefusal` turns an error into the reason, for example that the AI credit is used up.
