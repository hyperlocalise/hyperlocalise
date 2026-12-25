# Showing figures

The parts every report is built from: its sections, tables, charts, switches and downloads.

- `report-section.tsx`: `ReportSection`, a titled part of a report, and `ReportSectionState`, which shows its figures, that they are loading or why they couldn't load. Also `ReportEmpty` and `ReportPager`
- `match-band-table.tsx` and `post-edit-bands-table.tsx`: words by match band, and how much people changed
- `report-chart.ts`: how a chart names its days, weeks and months, and which bars are not complete. The charts are `BarChart` and `RankedBars` from `components/ui`
- `segmented-switch.tsx`, `unit-switch.tsx` and `report-select.tsx`: a report's own choices
- `download-csv-button.tsx`: `DownloadCsvButton`, which says next to itself when a download fails
- `report-format.ts` and `ai-usage-labels.ts`: how counts, money, steps, bands and AI use are written
- `report-read.ts`: `ReportRead`, the figures and whether they are loading or failed

```tsx
<ReportSection title="Finished words" actions={<DownloadCsvButton download={downloadCsv} />}>
  <ReportSectionState query={read}>{(data) => <Text>{data.total}</Text>}</ReportSectionState>
</ReportSection>
```

The app loads the figures and passes them as a `ReportRead`. With `isRefused`, figures that were
already loaded leave the screen.
