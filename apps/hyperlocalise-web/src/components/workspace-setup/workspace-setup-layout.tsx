"use client";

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
import { Box } from "@/components/ui/layout/box";
import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";

import { BrandLogomark } from "@/components/brand/brand-logomark";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { workspaceSetupLayoutMessages as messages } from "./workspace-setup-layout.messages";

/** Scenes painted in the styles of crafts from around the world, one per setup step. */
export const WORKSPACE_SETUP_SCENES = {
  workspace: "/images/scenes/woodblock-japan.webp",
  project: "/images/scenes/petrykivka-ukraine.webp",
  content: "/images/scenes/folk-embroidery-mexico.webp",
  knowledge: "/images/scenes/minhwa-korea.webp",
  team: "/images/scenes/iznik-turkiye.webp",
  done: "/images/scenes/rickshaw-art-bangladesh.webp",
  join: "/images/scenes/sandstone-relief-cambodia.webp",
} as const;

/**
 * Steps a new workspace's creator goes through: workspace, project, content, glossary
 * and memory, team. The setup store drops steps the person can't do, so it can end up shorter.
 */
export const WORKSPACE_SETUP_STEP_COUNT = 5;

const GRAIN_TEXTURE = "/images/scenes/grain.webp";

export type WorkspaceSetupProgress = {
  current: number;
  total: number;
  optional?: boolean;
};

function StepProgress({ current, total, optional }: WorkspaceSetupProgress) {
  const intl = useIntl();
  return (
    <Row spacing="1.5u" alignY="center" width="auto">
      {/* On phones the text beside the bars says it, because five bars leave the logo no room. */}
      {/* oxlint-disable-next-line hyperlocalise/no-raw-html -- hidden on phones only */}
      <div
        className="flex items-center gap-2 max-sm:hidden"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={current}
        aria-label={intl.formatMessage(messages.progressLabel)}
      >
        {Array.from({ length: total }, (_, index) => (
          <span
            key={index}
            className={cn(
              "h-[3px] w-6 rounded-xs",
              index < current ? "bg-foreground" : "bg-border",
            )}
          />
        ))}
      </div>
      <Text size="small" tone="subtle">
        <FormattedMessage
          {...(optional ? messages.stepOfOptional : messages.stepOf)}
          values={{ current, total }}
        />
      </Text>
    </Row>
  );
}

/** The heading every step uses: a statement, then a muted line that says what to do. */
export function WorkspaceSetupHeadline({ title, detail }: { title: ReactNode; detail: ReactNode }) {
  return (
    <Title tagName="h1" typographyRole="page-title" wrapStyle="balance">
      {title}
      {detail ? (
        <>
          {" "}
          <Text size="inherit" tagName="span" tone="subtle">
            {detail}
          </Text>
        </>
      ) : null}
    </Title>
  );
}

/** A small uppercase label over a group in a step, such as "What we set up". */
export function WorkspaceSetupSectionHeading({ children }: { children: ReactNode }) {
  return (
    <Title tagName="h2" typographyRole="label-title" tone="subtlest" capitalization="label">
      {children}
    </Title>
  );
}

/**
 * Full-screen split layout for creating and setting up a workspace: the step on the
 * left, a painted scene on the right with a preview of the workspace as it fills up.
 */
export function WorkspaceSetupLayout({
  progress,
  scene,
  preview,
  signedInAs,
  children,
}: {
  progress: WorkspaceSetupProgress | null;
  scene: string;
  /** Drawn over the scene, such as a window showing the workspace so far. */
  preview?: ReactNode;
  signedInAs?: string;
  children: ReactNode;
}) {
  const intl = useIntl();
  return (
    <main className="flex min-h-svh gap-4 bg-background p-4 text-foreground">
      <div className="flex min-w-0 grow basis-0 flex-col justify-between gap-10 pt-3 pe-2 pb-6 ps-2 sm:pe-10 sm:ps-8">
        <Box
          tagName="header"
          display="flex"
          minHeight="bar"
          flexSize="fixed"
          alignY="center"
          alignX="spaceBetween"
          spacing="2u"
        >
          <Row spacing="1u" alignY="center" width="auto">
            <BrandLogomark
              surface="light"
              width={24}
              height={24}
              sizes="24px"
              alt={intl.formatMessage(messages.logoAlt)}
              className="size-6 rounded-lg"
            />
            <Text tagName="span" weight="bold">
              <FormattedMessage {...messages.brandName} />
            </Text>
          </Row>
          {progress ? <StepProgress {...progress} /> : null}
        </Box>

        <div className="flex w-full max-w-[500px] flex-col gap-10 sm:ps-8">{children}</div>

        <Row tagName="footer" spacing="2u" alignX="spaceBetween" alignY="center">
          <Text size="small" tone="subtle">
            {signedInAs ? (
              <FormattedMessage {...messages.signedInAs} values={{ name: signedInAs }} />
            ) : null}
          </Text>
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...messages.needHelp}
              values={{
                link: (chunks) => (
                  <Link className="font-medium text-foreground hover:underline" href="/contact">
                    {chunks}
                  </Link>
                ),
              }}
            />
          </Text>
        </Row>
      </div>

      <div
        aria-hidden
        className="relative hidden w-[57%] max-w-[820px] shrink-0 overflow-hidden rounded-2xl bg-primary-solid lg:block"
      >
        <Image
          src={scene}
          alt=""
          fill
          priority
          sizes="(min-width: 1024px) 57vw, 1px"
          className="object-cover"
        />
        <div
          className="absolute inset-0 opacity-90 mix-blend-overlay"
          style={{ backgroundImage: `url(${GRAIN_TEXTURE})`, backgroundSize: "512px" }}
        />
        <div className="absolute start-8 top-7 text-white">
          <Text size="small" weight="medium" tone="inherit">
            <FormattedMessage {...messages.sceneCaption} />
          </Text>
        </div>
        {preview}
      </div>
    </main>
  );
}
