# Translating files

Having the agent translate a file.

- `translate-file-dialog.tsx`: `TranslateFileDialog`, with the locales, the model and what fills strings before the agent does

The app keeps the choices, because the cost of a job depends on them, and creates the job. It passes the
menu for the model with its error, note and cost, and the rows of the settings that can be changed for one
job. A `problem` with the file, or a project without target locales, leaves only a button to close.
