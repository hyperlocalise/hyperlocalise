# Editing experiments

The page of one experiment: its versions, its audience and traffic, and its activity.

- `experiment-page.tsx`: `HyperlabExperimentPage`
- `experiment-changes.ts`: `ExperimentChanges`, what the page can send. The app implements it
- `experiment-activity.tsx`: `HyperlabExperimentActivity`, who changed what

Inside: `changing-variants` (versions, their flags and strings), `changing-traffic` (name, dates,
audience and split), `changing-status` (start, stop, archive, delete) and `saving-changes` (sends
every change of the page at once).

The unsaved changes are in `HyperlabExperimentStore`, in `running-experiments`.
