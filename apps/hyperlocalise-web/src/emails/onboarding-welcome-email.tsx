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
import type { ReactNode } from "react";
import { Heading, Section, Text } from "react-email";

import {
  EMAIL_COLORS,
  EmailButton,
  EmailFrame,
  EmailLink,
  emailText,
  emailTitle,
} from "./parts/email-parts";

export type OnboardingWelcomeEmailProps = {
  firstName?: string | null;
  appUrl: string;
  gettingStartedUrl: string;
  mcpDocsUrl: string;
  cliDocsUrl: string;
  mcpUrl: string;
  /** Where the pictures are: the app's address and `EMAIL_IMAGES_PATH`. */
  imagesUrl: string;
  claudeSnippet: string;
  codexSnippet: string;
};

export const ONBOARDING_CLI_GITHUB_ACTION_SNIPPET =
  "- uses: hyperlocalise/hyperlocalise/install@v1";

export const ONBOARDING_WELCOME_EMAIL_SUBJECT = "Getting started with Hyperlocalise";

export function onboardingWelcomeGreeting(firstName?: string | null): string {
  const name = displayFirstName(firstName);
  return name
    ? `Hello ${name}, and welcome to Hyperlocalise.`
    : "Hello, and welcome to Hyperlocalise.";
}

export function displayFirstName(firstName?: string | null): string | null {
  const trimmed = firstName?.trim().replace(/\s+/g, " ");
  if (!trimmed || trimmed.length > 80) {
    return null;
  }
  return trimmed;
}

export function onboardingWelcomeEmailText(props: OnboardingWelcomeEmailProps): string {
  return [
    onboardingWelcomeGreeting(props.firstName),
    "",
    "Hyperlocalise is infrastructure for multilingual content operations. Create a project, add source files, then review translations in the workspace or connect git, the CLI, and your coding agent.",
    "",
    "Here are a few ways to get started:",
    "",
    "Create a project",
    "Open Projects, name the project, and choose the source locale plus the target locales you need now.",
    "",
    "Add source content",
    "Upload JSON, YAML, XLIFF, PO, or other supported files from Files, or connect GitHub under Integrations.",
    "",
    "Use the CLI in GitHub Actions",
    "When source files live in a repo, install the CLI in CI, store an organization API key as HYPERLOCALISE_API_KEY, and run sync push to upload sources.",
    "",
    ONBOARDING_CLI_GITHUB_ACTION_SNIPPET,
    "Then: hyperlocalise sync push",
    "",
    "Connect Hyperlocalise's MCP",
    "MCP lets your agent read projects, files, glossaries, and jobs in your workspace. Open Overview, pick Claude, Codex, or Cursor, and follow the snippet.",
    "",
    `Claude: ${props.claudeSnippet}`,
    `Codex: ${props.codexSnippet}`,
    `MCP URL: ${props.mcpUrl}`,
    "",
    `Open Hyperlocalise: ${props.appUrl}`,
    `Getting started: ${props.gettingStartedUrl}`,
    `CLI in GitHub Actions: ${props.cliDocsUrl}`,
    `MCP docs: ${props.mcpDocsUrl}`,
    "",
    "You received this because you created a Hyperlocalise account.",
  ].join("\n");
}

export function OnboardingWelcomeEmail({
  firstName,
  appUrl,
  gettingStartedUrl,
  mcpDocsUrl,
  cliDocsUrl,
  mcpUrl,
  imagesUrl,
  claudeSnippet,
  codexSnippet,
}: OnboardingWelcomeEmailProps) {
  const greeting = onboardingWelcomeGreeting(firstName);

  return (
    <EmailFrame
      imagesUrl={imagesUrl}
      preview={greeting}
      sender="Hyperlocalise"
      footer={
        <>
          You received this because you created a Hyperlocalise account.
          <br />
          <EmailLink href={gettingStartedUrl}>Getting started</EmailLink>
          {" · "}
          <EmailLink href={cliDocsUrl}>CLI in GitHub Actions</EmailLink>
          {" · "}
          <EmailLink href={mcpDocsUrl}>MCP docs</EmailLink>
        </>
      }
    >
      <Heading as="h1" className="hl-text" style={{ ...emailTitle, marginBottom: 12 }}>
        {greeting}
      </Heading>
      <Text className="hl-text" style={{ ...emailText, marginBottom: 16 }}>
        Hyperlocalise is infrastructure for multilingual content operations. Create a project, add
        source files, then review translations in the workspace or connect git, the CLI, and your
        coding agent.
      </Text>

      <Text className="hl-text" style={{ ...emailText, marginBottom: 24 }}>
        Here are a few ways to get started:
      </Text>

      <OnboardingStepSection title="Create a project">
        <Text className="hl-text" style={stepBodyText}>
          Open <strong>Projects</strong>, name the project, and choose the source locale plus the
          target locales you need now.
        </Text>
      </OnboardingStepSection>

      <OnboardingStepSection title="Add source content">
        <Text className="hl-text" style={stepBodyText}>
          Upload JSON, YAML, XLIFF, PO, or other supported files from <strong>Files</strong>, or
          connect GitHub under <strong>Integrations</strong>.
        </Text>
      </OnboardingStepSection>

      <OnboardingStepSection title="Use the CLI in GitHub Actions">
        <Text className="hl-text" style={stepBodyText}>
          When source files live in a repo, install the CLI in CI, store an organization API key as{" "}
          <strong>HYPERLOCALISE_API_KEY</strong>, and run{" "}
          <code style={inlineCode}>hyperlocalise sync push</code> to upload sources. Setup notes are
          in our <EmailLink href={cliDocsUrl}>GitHub Actions docs</EmailLink>.
        </Text>
        <Section className="hl-well" style={snippetCard}>
          <Text className="hl-text" style={snippetText}>
            {ONBOARDING_CLI_GITHUB_ACTION_SNIPPET}
          </Text>
        </Section>
      </OnboardingStepSection>

      <OnboardingStepSection title="Connect Hyperlocalise's MCP">
        <Text className="hl-text" style={stepBodyText}>
          MCP lets your agent read projects, files, glossaries, and jobs in your workspace. Open{" "}
          <strong>Overview</strong>, pick Claude, Codex, or Cursor, and follow the snippet. Setup
          notes are in our <EmailLink href={mcpDocsUrl}>MCP docs</EmailLink>.
        </Text>
        <Section className="hl-well" style={{ ...snippetCard, marginBottom: 8 }}>
          <Text className="hl-text" style={snippetText}>
            {claudeSnippet}
          </Text>
        </Section>
        <Section className="hl-well" style={snippetCard}>
          <Text className="hl-text" style={snippetText}>
            {codexSnippet}
          </Text>
        </Section>
        <Text
          className="hl-muted"
          style={{ ...stepBodyText, fontSize: 13, color: EMAIL_COLORS.muted, marginBottom: 0 }}
        >
          MCP URL: {mcpUrl}
        </Text>
      </OnboardingStepSection>

      <EmailButton href={appUrl}>Open Hyperlocalise</EmailButton>
    </EmailFrame>
  );
}

function OnboardingStepSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Section style={{ margin: "0 0 24px" }}>
      <Heading as="h2" className="hl-text" style={stepHeading}>
        {title}
      </Heading>
      {children}
    </Section>
  );
}

const stepHeading = {
  ...emailText,
  margin: "0 0 4px",
  fontWeight: 600,
};

const stepBodyText = {
  ...emailText,
  margin: "0 0 12px",
};

const snippetCard = {
  backgroundColor: EMAIL_COLORS.well,
  borderRadius: 6,
  padding: "10px 12px",
  marginBottom: 12,
};

const snippetText = {
  margin: 0,
  fontSize: 13,
  lineHeight: "20px",
  color: EMAIL_COLORS.text,
  fontFamily:
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
  wordBreak: "break-all" as const,
};

const inlineCode = {
  fontFamily:
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
  fontSize: 13,
};

export default OnboardingWelcomeEmail;
