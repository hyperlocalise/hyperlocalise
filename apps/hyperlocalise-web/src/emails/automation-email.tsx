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
import { Markdown } from "react-email";

import {
  RUN_OUTCOMES,
  type RunOutcome,
  type RunSummary,
} from "@/agents/automations/workspace/agent/summary-message";
import { getLocaleLabel } from "@/lib/i18n/locales";

import type { EmailIcon } from "./parts/email-icons";
import {
  EMAIL_COLORS,
  EmailButton,
  EmailFacts,
  EmailFrame,
  EmailHero,
  EmailLanguage,
  emailText,
} from "./parts/email-parts";

export type AutomationEmailProps = {
  summary: RunSummary;
  /** What the agent or a tool wrote about the run, in Markdown. */
  message: string | null;
  workspaceName: string;
  automationUrl: string | null;
  /** Where the pictures are: the app's address and `EMAIL_IMAGES_PATH`. */
  imagesUrl: string;
};

const ICONS: Record<RunOutcome, EmailIcon> = {
  completed: "done-green",
  failed: "failed-red",
  skipped: "stopped-grey",
  cancelled: "stopped-grey",
};

const heading = { ...emailText, fontWeight: 600, margin: "16px 0 4px", color: undefined };
const paragraph = { ...emailText, margin: "0 0 12px", color: undefined };
const list = { ...paragraph, paddingLeft: 20 };

/**
 * The message can quote pull requests and web pages, so it gets no HTML, no pictures and no link that
 * hides where it leads: `[text](address)` becomes `text (address)`. An address on its own is a link.
 */
function safeMarkdown(message: string) {
  return (
    message
      .replaceAll("<", "&lt;")
      .replaceAll("![", "[")
      .replaceAll(/\[([^[\]]+)\]\((https?:\/\/[^\s()]+)\)/g, "$1 ($2)")
      // Every other way to write one, such as with a title or a reference, stays as it was typed.
      .replaceAll(/\]([(:])/g, "] $1")
  );
}

/** What an automation did, sent to the people its email tool names. */
export function AutomationEmail({
  summary,
  message,
  workspaceName,
  automationUrl,
  imagesUrl,
}: AutomationEmailProps) {
  const { outcome, name, why, next, sourceFilename, locales, projectName } = summary;
  const { label } = RUN_OUTCOMES[outcome];
  const facts = [
    why ? { label: "Why", value: why } : null,
    sourceFilename ? { label: "File", value: sourceFilename } : null,
    locales.length > 0
      ? {
          label: locales.length === 1 ? "Language" : "Languages",
          value: locales.map((locale) => (
            <div key={locale}>
              <EmailLanguage
                imagesUrl={imagesUrl}
                locale={locale}
                readerLocale="en"
                name={getLocaleLabel(locale)}
                showCode
              />
            </div>
          )),
        }
      : null,
    projectName ? { label: "Project", value: projectName } : null,
  ].filter((fact) => fact !== null);

  return (
    <EmailFrame
      imagesUrl={imagesUrl}
      preview={`${label}: ${name}`}
      sender={workspaceName}
      senderNote="on Hyperlocalise"
      footer="You get this because this automation sends you an email. You can change that in the automation."
    >
      <EmailHero
        imagesUrl={imagesUrl}
        icon={ICONS[outcome]}
        status={label}
        title={name}
        note={next}
      />
      {message ? (
        <div className="hl-text" style={{ ...emailText, marginTop: 20, overflowWrap: "anywhere" }}>
          <Markdown
            markdownCustomStyles={{
              h1: heading,
              h2: heading,
              h3: heading,
              h4: heading,
              h5: heading,
              h6: heading,
              p: paragraph,
              ul: list,
              ol: list,
              li: { margin: "0 0 4px" },
              link: { color: EMAIL_COLORS.link },
              codeInline: { fontFamily: "monospace", fontSize: 13 },
            }}
          >
            {safeMarkdown(message)}
          </Markdown>
        </div>
      ) : null}
      <EmailFacts facts={facts} />
      {automationUrl ? <EmailButton href={automationUrl}>Open the automation</EmailButton> : null}
    </EmailFrame>
  );
}
