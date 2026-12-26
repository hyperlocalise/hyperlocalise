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
import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "react-email";

import type { ReportEmailFrequency } from "@/lib/go-svc/go-svc-reports-api";
import type { ReportEmailContent, ReportEmailTable } from "@/lib/reporting/report-email-content";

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
  brandLogoUrl: string;
};

const PAGE_BG = "#F7F7F7";
const CARD_BG = "#FFFFFF";
const TEXT = "#000000";
const MUTED = "#6B7280";
const LINK = "#2563EB";
const DIVIDER = "#E5E7EB";
const PRIMARY = "#006BFF";

const FREQUENCY_NOTES: Record<ReportEmailFrequency, string> = {
  daily: "You get this report every day because you scheduled it.",
  weekly: "You get this report every week because you scheduled it.",
  monthly: "You get this report every month because you scheduled it.",
};

const text = { margin: 0, fontSize: 14, lineHeight: "20px", color: TEXT };
const small = { margin: 0, fontSize: 13, lineHeight: "18px", color: MUTED };

export function reportEmailSubject({
  title,
  workspaceName,
  dates,
}: Pick<ReportEmailProps, "title" | "workspaceName" | "dates">) {
  return `${title} for ${workspaceName}: ${dates.charAt(0).toLowerCase()}${dates.slice(1)}`;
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

function FiguresTable({ table }: { table: ReportEmailTable }) {
  const cell = (index: number) =>
    ({
      padding: index === 0 ? "8px 0" : "8px 0 8px 12px",
      textAlign: index === 0 ? "left" : "right",
      verticalAlign: "top",
      fontSize: 13,
      lineHeight: "18px",
      borderBottom: `1px solid ${DIVIDER}`,
      wordBreak: index === 0 ? "break-word" : "normal",
    }) as const;
  return (
    <Section style={{ marginTop: 24 }}>
      <table width="100%" cellPadding={0} cellSpacing={0} style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr>
            {table.columns.map((column, index) => (
              <th
                key={column}
                scope="col"
                style={{ ...cell(index), color: MUTED, fontWeight: 500 }}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((value, index) => (
                <td key={table.columns[index]} style={{ ...cell(index), color: TEXT }}>
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.moreRows > 0 ? (
        <Text style={{ ...small, marginTop: 8 }}>{moreRowsNote(table.moreRows)}</Text>
      ) : null}
    </Section>
  );
}

export function ReportEmail(props: ReportEmailProps) {
  const { title, workspaceName, dates, filters, frequency, content, attached } = props;
  return (
    <Html lang="en">
      <Head />
      <Preview>
        {content.figures.map(({ label, value }) => `${label}: ${value}`).join(", ")}
      </Preview>
      <Body
        style={{
          backgroundColor: PAGE_BG,
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
          margin: 0,
          padding: "32px 12px",
        }}
      >
        <Container
          style={{
            backgroundColor: CARD_BG,
            borderRadius: 8,
            maxWidth: 600,
            padding: "32px 32px 28px",
          }}
        >
          <Section>
            <Row>
              <Column style={{ width: 28, verticalAlign: "middle" }}>
                <Img
                  src={props.brandLogoUrl}
                  width={24}
                  height={24}
                  alt="Hyperlocalise"
                  style={{ display: "block" }}
                />
              </Column>
              <Column style={{ verticalAlign: "middle", paddingLeft: 8 }}>
                <Text style={{ ...text, fontSize: 15, fontWeight: 700 }}>{workspaceName}</Text>
              </Column>
            </Row>
          </Section>

          <Heading
            as="h1"
            style={{
              margin: "28px 0 4px",
              fontSize: 22,
              fontWeight: 700,
              lineHeight: "30px",
              color: TEXT,
            }}
          >
            {title}
          </Heading>
          <Text style={{ ...text, color: MUTED }}>{[dates, ...filters].join(" · ")}</Text>

          <Hr style={{ borderColor: DIVIDER, margin: "24px 0 8px" }} />

          {content.figures.map(({ label, value, change }) => (
            <Row key={label}>
              <Column style={{ padding: "10px 12px 10px 0", verticalAlign: "top" }}>
                <Text style={text}>{label}</Text>
                {change ? <Text style={small}>{change}</Text> : null}
              </Column>
              <Column align="right" style={{ padding: "10px 0", verticalAlign: "top" }}>
                <Text style={{ ...text, fontSize: 18, fontWeight: 600, lineHeight: "24px" }}>
                  {value}
                </Text>
              </Column>
            </Row>
          ))}

          {content.table ? (
            <FiguresTable table={content.table} />
          ) : (
            <Text style={{ ...text, marginTop: 16, color: MUTED }}>
              Nothing to list for these dates.
            </Text>
          )}

          {notesOf(props).map((note) => (
            <Text key={note} style={{ ...small, marginTop: 12 }}>
              {note}
            </Text>
          ))}

          <Section style={{ marginTop: 28 }}>
            <Button
              href={props.reportUrl}
              style={{
                backgroundColor: PRIMARY,
                borderRadius: 6,
                color: "#FFFFFF",
                display: "inline-block",
                fontSize: 14,
                fontWeight: 600,
                lineHeight: "20px",
                padding: "10px 18px",
                textDecoration: "none",
              }}
            >
              Open the report
            </Button>
          </Section>
          <Text style={{ ...small, marginTop: 16 }}>{filesNote(attached)}</Text>
        </Container>

        <Container style={{ maxWidth: 600, padding: "16px 8px 0" }}>
          <Text style={{ margin: 0, fontSize: 12, lineHeight: "18px", color: MUTED }}>
            {FREQUENCY_NOTES[frequency]}{" "}
            <Link href={props.settingsUrl} style={{ color: LINK, textDecoration: "none" }}>
              Change or stop it
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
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
            ([name, ...values]) =>
              `- ${name}: ${values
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
