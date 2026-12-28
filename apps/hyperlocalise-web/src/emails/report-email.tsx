/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { Text } from "react-email";

import type { ReportEmailFrequency } from "@/lib/go-svc/go-svc-reports-api";
import { getLocaleLabel } from "@/lib/i18n/locales";
import {
  LANGUAGE_COLUMN,
  type ReportEmailContent,
  type ReportEmailFigure,
  type ReportEmailTable,
} from "@/lib/reporting/report-email-content";

import {
  EMAIL_COLORS,
  EmailButton,
  EmailFrame,
  EmailHero,
  EmailLanguage,
  EmailLink,
  emailSmallText,
  emailText,
} from "./parts/email-parts";

export type ReportEmailProps = {
  /** The report's name, such as "Word counts". */
  title: string;
  workspaceName: string;
  dates: string;
  /** What the report is narrowed to, such as a project's name. */
  filters: string[];
  frequency: ReportEmailFrequency;
  content: ReportEmailContent;
  /** Recent work was still being counted when the report was read. */
  stillUpdating: boolean;
  /** The report is attached as CSV. */
  attached: boolean;
  /** The report on the Reports page, with the same dates and filters. */
  reportUrl: string;
  /** Where the schedule can be changed or stopped. */
  settingsUrl: string;
  /** Where the pictures are: the app's address and `EMAIL_IMAGES_PATH`. */
  imagesUrl: string;
};

const FREQUENCY_NAMES: Record<ReportEmailFrequency, string> = {
  daily: "Daily report",
  weekly: "Weekly report",
  monthly: "Monthly report",
};

const FREQUENCY_NOTES: Record<ReportEmailFrequency, string> = {
  daily: "You get this report every day because you scheduled it.",
  weekly: "You get this report every week because you scheduled it.",
  monthly: "You get this report every month because you scheduled it.",
};

const muted = { ...emailSmallText, color: EMAIL_COLORS.muted };

export function reportEmailSubject({
  title,
  workspaceName,
  dates,
}: Pick<ReportEmailProps, "title" | "workspaceName" | "dates">) {
  return `${title} for ${workspaceName}: ${dates.replace(/^As of/, "as of")}`;
}

function moreRowsNote(moreRows: number) {
  return `${moreRows.toLocaleString("en-US")} more in the report.`;
}

function filesNote(attached: boolean) {
  return attached
    ? "The report is attached as a CSV file. Days are in UTC."
    : "The report is too large to attach. Open it to download it as CSV. Days are in UTC.";
}

function notesOf({ content, stillUpdating }: ReportEmailProps) {
  return stillUpdating
    ? [...content.notes, "Some recent work was still being counted, so figures may change."]
    : content.notes;
}

const FIGURES_IN_A_ROW = 3;

/** The headline figures side by side, each with how it moved. */
function Figures({ figures }: { figures: ReportEmailFigure[] }) {
  const rows = Array.from({ length: Math.ceil(figures.length / FIGURES_IN_A_ROW) }, (_, index) =>
    figures.slice(index * FIGURES_IN_A_ROW, (index + 1) * FIGURES_IN_A_ROW),
  );
  return (
    <table
      width="100%"
      cellPadding={0}
      cellSpacing={0}
      role="presentation"
      style={{ borderCollapse: "collapse", tableLayout: "fixed", marginTop: 8 }}
    >
      <tbody>
        {rows.map((row) => (
          <tr key={row[0]!.label}>
            {row.map(({ label, value, change }) => (
              <td key={label} style={{ padding: "16px 12px 0 0", verticalAlign: "top" }}>
                <Text className="hl-text" style={emailSmallText}>
                  {label}
                </Text>
                <Text
                  className="hl-text"
                  style={{ ...emailText, fontSize: 22, lineHeight: "32px", fontWeight: 600 }}
                >
                  {value}
                </Text>
                {change ? (
                  <Text className="hl-muted" style={{ ...muted, fontSize: 12 }}>
                    {change}
                  </Text>
                ) : null}
              </td>
            ))}
            {row.length < FIGURES_IN_A_ROW && rows.length > 1 ? (
              <td colSpan={FIGURES_IN_A_ROW - row.length} />
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const cell = (index: number) =>
  ({
    padding: index === 0 ? "8px 0" : "8px 0 8px 12px",
    borderTop: `1px solid ${EMAIL_COLORS.line}`,
    textAlign: index === 0 ? "left" : "right",
    verticalAlign: "top",
    fontSize: 13,
    lineHeight: "18px",
    overflowWrap: index === 0 ? "anywhere" : "normal",
    wordBreak: index === 0 ? "break-word" : "normal",
  }) as const;

function FiguresTable({ table, imagesUrl }: { table: ReportEmailTable; imagesUrl: string }) {
  const { columns, rows, amounts } = table;
  const languageColumn = columns.indexOf(LANGUAGE_COLUMN);
  const largest = Math.max(1, ...(amounts ?? []));
  return (
    <>
      <table
        width="100%"
        cellPadding={0}
        cellSpacing={0}
        style={{ borderCollapse: "collapse", marginTop: 24 }}
      >
        <thead>
          <tr>
            {columns.map((column, index) => (
              <th
                key={column}
                scope="col"
                className="hl-muted"
                style={{
                  ...cell(index),
                  borderTop: 0,
                  color: EMAIL_COLORS.muted,
                  fontWeight: 500,
                }}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((value, index) => (
                <td
                  key={columns[index]}
                  className="hl-text hl-line"
                  style={{ ...cell(index), color: EMAIL_COLORS.text }}
                >
                  {index === languageColumn && value ? (
                    <EmailLanguage
                      imagesUrl={imagesUrl}
                      locale={value}
                      readerLocale="en"
                      name={getLocaleLabel(value)}
                      showCode
                    />
                  ) : (
                    value
                  )}
                  {amounts && index === 0 ? (
                    <Bar share={(amounts[rowIndex] ?? 0) / largest} />
                  ) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.moreRows > 0 ? (
        <Text className="hl-muted" style={{ ...muted, marginTop: 8 }}>
          {moreRowsNote(table.moreRows)}
        </Text>
      ) : null}
    </>
  );
}

/** A row's figure against the largest one, as on the Reports page. */
function Bar({ share }: { share: number }) {
  return (
    <div
      aria-hidden
      className="hl-well"
      style={{ marginTop: 6, height: 6, borderRadius: 3, backgroundColor: EMAIL_COLORS.well }}
    >
      <div
        style={{
          width: `${Math.round(share * 100)}%`,
          height: 6,
          borderRadius: 3,
          backgroundColor: EMAIL_COLORS.bar,
        }}
      />
    </div>
  );
}

export function ReportEmail(props: ReportEmailProps) {
  const { title, workspaceName, dates, filters, frequency, content, attached, imagesUrl } = props;
  return (
    <EmailFrame
      imagesUrl={imagesUrl}
      preview={content.figures.map(({ label, value }) => `${label}: ${value}`).join(", ")}
      sender={workspaceName}
      senderNote="on Hyperlocalise"
      footer={
        <>
          {FREQUENCY_NOTES[frequency]}{" "}
          <EmailLink href={props.settingsUrl}>Change or stop it</EmailLink>
        </>
      }
    >
      <EmailHero
        imagesUrl={imagesUrl}
        icon="chart-blue"
        status={FREQUENCY_NAMES[frequency]}
        title={title}
        note={[dates, ...filters].join(" · ")}
      />
      <Figures figures={content.figures} />
      {content.table ? (
        <FiguresTable table={content.table} imagesUrl={imagesUrl} />
      ) : (
        <Text className="hl-muted" style={{ ...emailText, ...muted, marginTop: 24 }}>
          Nothing to list for these dates.
        </Text>
      )}
      {notesOf(props).map((note) => (
        <Text key={note} className="hl-muted" style={{ ...muted, marginTop: 12 }}>
          {note}
        </Text>
      ))}
      <Text className="hl-text" style={{ ...emailSmallText, marginTop: 16 }}>
        {filesNote(attached)}
      </Text>
      <EmailButton href={props.reportUrl}>Open the report</EmailButton>
    </EmailFrame>
  );
}

export function reportEmailPlainText(props: ReportEmailProps): string {
  const { title, workspaceName, dates, filters, content, attached, frequency } = props;
  const { table } = content;
  return [
    `${title} for ${workspaceName}`,
    [dates, ...filters].join(" · "),
    "",
    ...content.figures.map(
      ({ label, value, change }) => `${label}: ${value}${change ? ` (${change})` : ""}`,
    ),
    "",
    ...(table
      ? [
          ...table.rows.map(
            ([name = "", ...values]) =>
              `- ${table.columns[0] === LANGUAGE_COLUMN ? getLocaleLabel(name) : name}: ${values
                .map((value, index) => `${table.columns[index + 1]} ${value || "none"}`)
                .join(", ")}`,
          ),
          ...(table.moreRows > 0 ? [moreRowsNote(table.moreRows)] : []),
        ]
      : ["Nothing to list for these dates."]),
    "",
    ...notesOf(props),
    filesNote(attached),
    "",
    `Open the report: ${props.reportUrl}`,
    `${FREQUENCY_NOTES[frequency]} Change or stop it: ${props.settingsUrl}`,
  ].join("\n");
}

export default ReportEmail;
