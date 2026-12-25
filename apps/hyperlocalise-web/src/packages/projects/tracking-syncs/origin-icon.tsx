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
import { ChatIcon, ImportIcon, ProjectFilesIcon } from "@/components/ui/app-icons";
import { CodeIcon, PackageIcon, TranslateIcon } from "@phosphor-icons/react";
import {
  siBitbucket,
  siGithub,
  siGitlab,
  siGoogledrive,
  siIntercom,
  siNotion,
  siSanity,
  siStoryblok,
  siWebflow,
  siZendesk,
  type SimpleIcon,
} from "simple-icons";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Text } from "@/components/ui/typography";

import type { FileOrigin } from "./content-source";

const BRAND_ICONS: Partial<Record<FileOrigin, SimpleIcon>> = {
  github: siGithub,
  gitlab: siGitlab,
  bitbucket: siBitbucket,
  google_drive: siGoogledrive,
  intercom: siIntercom,
  notion: siNotion,
  sanity: siSanity,
  sanity_plugin: siSanity,
  storyblok: siStoryblok,
  webflow: siWebflow,
  zendesk: siZendesk,
};

const LOGO_FILES: Partial<Record<FileOrigin, string>> = {
  contentful: "contentful-logo.svg",
  braze: "braze-logo.svg",
  iterable: "iterable-logo.png",
  customer_io: "customerio-logo.svg",
  loops: "loops-logo.png",
  hubspot: "hubspot-logo.svg",
  mailchimp: "mailchimp-logo.svg",
  figma: "figma-logo.svg",
  canva: "canva-logo.svg",
};

const TOOL_ICONS = {
  uploads: { icon: ImportIcon, tone: "positive" },
  api: { icon: CodeIcon, tone: "info" },
  agent: { icon: ChatIcon, tone: "primary" },
  translations: { icon: TranslateIcon, tone: "info" },
  sample: { icon: PackageIcon, tone: "warn" },
  other: { icon: ProjectFilesIcon, tone: "subtle" },
} as const;

/** The logo of a service, or the icon of another way files get in. The name stands beside it. */
export function OriginIcon({
  origin,
  size = "medium",
}: {
  origin: FileOrigin;
  /** `small` is for a value in an `OptionRow`, as large as its other icons. */
  size?: "small" | "medium";
}) {
  const className = size === "small" ? "size-3.5 shrink-0" : "shrink-0";
  const brand = BRAND_ICONS[origin];
  if (brand) {
    return <SimpleBrandIcon icon={brand} colored className={className} />;
  }
  const logo = LOGO_FILES[origin];
  if (logo) {
    return <IntegrationLogo src={`/images/${logo}`} className={className} />;
  }
  const { icon: ToolIcon, tone } =
    TOOL_ICONS[origin as keyof typeof TOOL_ICONS] ?? TOOL_ICONS.other;
  return (
    <Text tagName="span" tone={tone} aria-hidden flexSize="fixed">
      <ToolIcon size={size === "small" ? 14 : 20} />
    </Text>
  );
}
