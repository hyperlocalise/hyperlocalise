# Emailing reports

Getting a report by email every day, week or month.

- `report-emails-button.tsx`: `ReportEmailsButton`, opens the schedule
- `report-emails-dialog.tsx`: `ReportEmailsDialog`, schedules the open report and lists the ones the person already gets
- `report-email.ts`: a scheduled report
- `report-email-view.ts`: which reports can come by email, and the filters each one keeps
- `report-email-date.ts`: the day a report comes

```tsx
<ReportEmailsButton
  onOpen={load}
  renderDialog={(onScheduled) => <ReportEmailsDialog {...dialog} onScheduled={onScheduled} />}
/>
```

The app loads, saves and stops the emails, and makes the links to each report.
