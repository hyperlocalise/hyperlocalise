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
import type { CSSProperties, ReactNode } from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Img,
  Link,
  Preview,
  Text,
} from "react-email";

import { getLocaleFlagEmoji, localeBadgeCode, localeDirection } from "@/lib/i18n/locales";

import { EMAIL_TONES, toneOfIcon, type EmailIcon, type EmailTone } from "./email-icons";

/**
 * The parts of every email we send, so that they share one look: what happened with its icon and
 * color, the facts on their own lines, and one button that names what it opens.
 *
 * Mail apps know little CSS. Sizes and colors are inline, columns are tables, and `<style>` only
 * adds what an email reads well without: our dark colors and the layout on a phone. Pictures are
 * often blocked, so each icon and flag has its word beside it.
 */

export const EMAIL_COLORS = {
  page: "#F5F5F6",
  card: "#FFFFFF",
  text: "#171717",
  muted: "#4B4E53",
  line: "#E4E5E7",
  well: "#F4F4F5",
  link: "#0A46D8",
  button: "#0A46D8",
  bar: "#4B80E8",
} as const;

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/** The classes carry the dark colors. Apple Mail follows them; Gmail and Outlook make their own. */
const STYLES = `
@media (prefers-color-scheme: dark) {
  .hl-page { background-color: #111112 !important }
  .hl-card { background-color: #1C1C1E !important; border-color: #37383B !important }
  .hl-text { color: #EDEDED !important }
  .hl-muted { color: #B4B6BA !important }
  .hl-line { border-color: #37383B !important }
  .hl-well { background-color: #28292B !important }
  .hl-link, .hl-blue { color: #8DB4FF !important }
  .hl-amber { color: #FFB04D !important }
  .hl-red { color: #FF7D84 !important }
  .hl-green { color: #5BD77F !important }
  .hl-grey { color: #B4B6BA !important }
}
@media (max-width: 480px) {
  .hl-room { padding: 8px !important }
  .hl-pad { padding: 20px !important }
  .hl-button { display: block !important; text-align: center !important }
}
`;

export const emailText = {
  margin: 0,
  fontSize: 14,
  lineHeight: "20px",
  color: EMAIL_COLORS.text,
} satisfies CSSProperties;

export const emailSmallText = { ...emailText, fontSize: 13, lineHeight: "18px" };

const wrapAnywhere = { overflowWrap: "anywhere", wordBreak: "break-word" } as const;

/** Where a line starts and ends. Not every mail app knows `margin-inline-start`. */
function sides(locale: string) {
  return localeDirection(locale) === "rtl"
    ? ({ start: "right", end: "left" } as const)
    : ({ start: "left", end: "right" } as const);
}

function padding(side: "left" | "right", size: number): CSSProperties {
  return side === "left" ? { paddingLeft: size } : { paddingRight: size };
}

/** A table that only lays out, read as if it were not there. */
function Layout({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <table
      role="presentation"
      width="100%"
      cellPadding={0}
      cellSpacing={0}
      style={{ borderCollapse: "collapse", ...style }}
    >
      <tbody>{children}</tbody>
    </table>
  );
}

/** Where the pictures of an email are, such as `https://hyperlocalise.com/images/email`. */
export type EmailImages = { imagesUrl: string };

/** The page, the card with the sender's name, and the line under it that says why it came. */
export function EmailFrame({
  imagesUrl,
  locale = "en",
  preview,
  sender,
  senderNote,
  footer,
  children,
}: EmailImages & {
  locale?: string;
  /** What a mail app shows after the subject. */
  preview: string;
  /** The workspace the email is about, or Hyperlocalise. */
  sender: string;
  /** "on Hyperlocalise", after the name of a workspace. */
  senderNote?: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  const direction = localeDirection(locale);
  const { start } = sides(locale);
  return (
    <Html lang={locale} dir={direction}>
      <Head>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <style>{STYLES}</style>
      </Head>
      <Preview>{preview}</Preview>
      <Body
        className="hl-page"
        style={{ backgroundColor: EMAIL_COLORS.page, fontFamily: FONT, margin: 0 }}
      >
        {/* Some mail apps drop what the page itself says about direction and color. */}
        <div
          dir={direction}
          className="hl-page hl-room"
          style={{ backgroundColor: EMAIL_COLORS.page, padding: "32px 12px", textAlign: start }}
        >
          <Container
            className="hl-card"
            style={{
              backgroundColor: EMAIL_COLORS.card,
              border: `1px solid ${EMAIL_COLORS.line}`,
              borderRadius: 12,
              borderCollapse: "separate",
              maxWidth: 560,
            }}
          >
            <Layout>
              <tr>
                <td className="hl-pad" style={{ padding: 32, textAlign: start }}>
                  <Layout style={{ marginBottom: 24 }}>
                    <tr>
                      <td style={{ width: 32, verticalAlign: "middle" }}>
                        <Img
                          src={`${imagesUrl}/logo.png`}
                          width={32}
                          height={32}
                          alt=""
                          style={{ display: "block" }}
                        />
                      </td>
                      <td style={{ verticalAlign: "middle", ...padding(start, 6) }}>
                        <Text className="hl-text" style={{ ...emailText, ...wrapAnywhere }}>
                          <strong style={{ fontWeight: 600 }}>{sender}</strong>
                          {senderNote ? (
                            <span className="hl-muted" style={{ color: EMAIL_COLORS.muted }}>
                              {" "}
                              {senderNote}
                            </span>
                          ) : null}
                        </Text>
                      </td>
                    </tr>
                  </Layout>
                  {children}
                </td>
              </tr>
            </Layout>
          </Container>
          <Container style={{ maxWidth: 560 }}>
            <Text
              className="hl-muted"
              style={{
                margin: 0,
                padding: "12px 12px 0",
                fontSize: 12,
                lineHeight: "18px",
                color: EMAIL_COLORS.muted,
                textAlign: start,
              }}
            >
              {footer}
            </Text>
          </Container>
        </div>
      </Body>
    </Html>
  );
}

export function EmailLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="hl-link"
      style={{ color: EMAIL_COLORS.link, textDecoration: "none" }}
    >
      {children}
    </Link>
  );
}

function IconPicture({ imagesUrl, icon, size }: EmailImages & { icon: EmailIcon; size: number }) {
  return (
    <Img
      src={`${imagesUrl}/${icon}.png`}
      width={size}
      height={size}
      alt=""
      style={{ display: "block" }}
    />
  );
}

/** Words in the color of a status. Always beside words that say it, never the color alone. */
export function EmailStatus({ tone, children }: { tone: EmailTone; children: ReactNode }) {
  return (
    <span className={`hl-${tone}`} style={{ color: EMAIL_TONES[tone].strong, fontWeight: 600 }}>
      {children}
    </span>
  );
}

/** What the email is about: the icon, what happened in its color, and the name of the thing. */
export function EmailHero({
  imagesUrl,
  locale = "en",
  icon,
  status,
  title,
  note,
}: EmailImages & {
  locale?: string;
  icon: EmailIcon;
  status: string;
  title: string;
  note?: ReactNode;
}) {
  return (
    <Layout>
      <tr>
        <td style={{ width: 40, verticalAlign: "top" }}>
          <IconPicture imagesUrl={imagesUrl} icon={icon} size={40} />
        </td>
        <td style={{ verticalAlign: "top", ...padding(sides(locale).start, 14) }}>
          <Text style={emailText}>
            <EmailStatus tone={toneOfIcon(icon)}>{status}</EmailStatus>
          </Text>
          <Heading as="h1" className="hl-text" style={emailTitle}>
            {title}
          </Heading>
          {note ? (
            <Text
              className="hl-muted"
              style={{ ...emailText, marginTop: 4, color: EMAIL_COLORS.muted }}
            >
              {note}
            </Text>
          ) : null}
        </td>
      </tr>
    </Layout>
  );
}

export const emailTitle = {
  margin: 0,
  fontSize: 20,
  lineHeight: "28px",
  fontWeight: 600,
  color: EMAIL_COLORS.text,
  ...wrapAnywhere,
} satisfies CSSProperties;

export function EmailHeading({ children }: { children: ReactNode }) {
  return (
    <Heading
      as="h2"
      className="hl-text"
      style={{ ...emailText, margin: "24px 0 8px", fontWeight: 600 }}
    >
      {children}
    </Heading>
  );
}

export type EmailFact = { label: string; value: ReactNode };

/** One fact a line, its name first. */
export function EmailFacts({ facts, locale = "en" }: { facts: EmailFact[]; locale?: string }) {
  if (facts.length === 0) return null;
  const { start, end } = sides(locale);
  const cell = {
    ...emailText,
    padding: "8px 0",
    borderTop: `1px solid ${EMAIL_COLORS.line}`,
    textAlign: start,
    verticalAlign: "top",
  } satisfies CSSProperties;
  return (
    <table
      width="100%"
      cellPadding={0}
      cellSpacing={0}
      style={{ borderCollapse: "collapse", marginTop: 20 }}
    >
      <tbody>
        {facts.map(({ label, value }) => (
          <tr key={label}>
            <th
              scope="row"
              className="hl-muted hl-line"
              style={{
                ...cell,
                ...padding(end, 12),
                width: 100,
                color: EMAIL_COLORS.muted,
                fontWeight: 400,
              }}
            >
              {label}
            </th>
            <td className="hl-text hl-line" style={{ ...cell, ...wrapAnywhere }}>
              {value}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Somebody's own words. Their line breaks stay. */
export function EmailQuote({ children, locale = "en" }: { children: string; locale?: string }) {
  const { start } = sides(locale);
  return (
    <div
      className="hl-line"
      style={{
        marginTop: 8,
        [start === "left" ? "borderLeft" : "borderRight"]: `3px solid ${EMAIL_COLORS.line}`,
        ...padding(start, 12),
      }}
    >
      <Text className="hl-text" style={{ ...emailText, ...wrapAnywhere }}>
        <EmailLines>{children}</EmailLines>
      </Text>
    </div>
  );
}

/** Text with its line breaks. Outlook ignores `white-space`. */
export function EmailLines({ children }: { children: string }) {
  return children.split("\n").map((line, index) => (
    <span key={index}>
      {index > 0 ? <br /> : null}
      {line}
    </span>
  ));
}

export function EmailButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <div style={{ marginTop: 24 }}>
      <Button
        href={href}
        className="hl-button"
        style={{
          backgroundColor: EMAIL_COLORS.button,
          borderRadius: 8,
          color: "#FFFFFF",
          display: "inline-block",
          fontSize: 14,
          fontWeight: 600,
          lineHeight: "20px",
          padding: "10px 20px",
          textDecoration: "none",
        }}
      >
        {children}
      </Button>
    </div>
  );
}

/** The flag of a language, or its letters when it has no single country. Its name goes beside it. */
function EmailFlag({ imagesUrl, locale, readerLocale }: EmailImages & EmailLanguageProps) {
  const flag = getLocaleFlagEmoji(locale);
  const { end } = sides(readerLocale);
  const gap = end === "right" ? { marginRight: 6 } : { marginLeft: 6 };
  if (!flag) {
    return (
      <span
        aria-hidden
        style={{
          ...gap,
          backgroundColor: EMAIL_TONES.grey.pale,
          borderRadius: 3,
          color: EMAIL_TONES.grey.strong,
          fontSize: 11,
          fontWeight: 600,
          lineHeight: "16px",
          padding: "0 4px",
        }}
      >
        {localeBadgeCode(locale)}
      </span>
    );
  }
  const region = Array.from(flag)
    .map((letter) => String.fromCharCode(letter.codePointAt(0)! - 0x1f1e6 + 97))
    .join("");
  return (
    <img
      src={`${imagesUrl}/flags/${region}.png`}
      width={20}
      height={20}
      alt=""
      style={{ ...gap, border: 0, verticalAlign: -5 }}
    />
  );
}

type EmailLanguageProps = {
  locale: string;
  /** The language the email is in. */
  readerLocale: string;
};

/** A language: its flag, its name and, where there is room, its code. */
export function EmailLanguage({
  imagesUrl,
  locale,
  readerLocale,
  name,
  showCode = false,
}: EmailImages & EmailLanguageProps & { name: string; showCode?: boolean }) {
  return (
    <span style={{ whiteSpace: "nowrap" }}>
      <EmailFlag imagesUrl={imagesUrl} locale={locale} readerLocale={readerLocale} />
      {name}
      {showCode && name !== locale ? (
        <span dir="ltr" className="hl-muted" style={{ color: EMAIL_COLORS.muted, fontSize: 13 }}>
          {" "}
          {locale}
        </span>
      ) : null}
    </span>
  );
}

/** One of several updates: its name is the link, and the facts follow on the next line. */
export function EmailUpdate({
  imagesUrl,
  locale = "en",
  icon,
  title,
  href,
  facts,
  children,
}: EmailImages & {
  locale?: string;
  icon: EmailIcon;
  title: string;
  href: string;
  facts: ReactNode[];
  children?: ReactNode;
}) {
  const { start } = sides(locale);
  const cell = {
    padding: "12px 0",
    borderTop: `1px solid ${EMAIL_COLORS.line}`,
    verticalAlign: "top",
  } as const;
  return (
    <Layout>
      <tr>
        <td className="hl-line" style={{ ...cell, width: 28 }}>
          <IconPicture imagesUrl={imagesUrl} icon={icon} size={28} />
        </td>
        <td className="hl-line" style={{ ...cell, ...padding(start, 12) }}>
          <Text style={{ ...emailText, ...wrapAnywhere, fontWeight: 500 }}>
            <EmailLink href={href}>{title}</EmailLink>
          </Text>
          <Text className="hl-text" style={{ ...emailSmallText, ...wrapAnywhere, marginTop: 2 }}>
            {facts.map((fact, index) => (
              <span key={index}>
                {index > 0 ? " · " : null}
                {fact}
              </span>
            ))}
          </Text>
          {children}
        </td>
      </tr>
    </Layout>
  );
}
