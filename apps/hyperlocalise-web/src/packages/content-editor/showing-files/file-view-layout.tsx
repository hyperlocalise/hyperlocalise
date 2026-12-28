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
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { Text, Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { showingFilesMessages } from "./showing-files.messages";

export function FileViewHeader({ children }: { children: ReactNode }) {
  return (
    <Box
      tagName="header"
      display="flex"
      flexSize="fixed"
      minHeight="header"
      alignY="center"
      border="bottom"
      borderTone="faint"
      background="canvas"
      paddingY="1u"
    >
      <Box display="flex" alignItems="center" height="full" paddingX="2u" width="full">
        {children}
      </Box>
    </Box>
  );
}

export function FileViewLocalePill({ children }: { children: ReactNode }) {
  return (
    <Box tagName="span" flexSize="fixed" hideBelow="small" display="inline-flex">
      <Box
        display="inline-flex"
        borderRadius="full"
        background="muted"
        paddingX="1u"
        paddingY="0.5u"
      >
        <Text size="xsmall" weight="medium" tone="subtle" tagName="span">
          {children}
        </Text>
      </Box>
    </Box>
  );
}

/**
 * The space below the header. Where its panes stand side by side, each scrolls by itself. On a phone
 * they stand below each other, and all of it scrolls, or the last one would be cut off.
 */
export function FileViewWorkspace({ children }: { children: ReactNode }) {
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- Box has no responsive overflow
    <div className="flex min-h-0 grow flex-col overflow-hidden bg-muted-faint max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:*:shrink-0">
      <Box
        display="flex"
        minHeight="0"
        flexSize="grow"
        flexDirection="column"
        padding={{ base: "2u", large: "3u" }}
      >
        {children}
      </Box>
    </div>
  );
}

export function FileViewWorkspaceContent({ children }: { children: ReactNode }) {
  return (
    <Box
      display="flex"
      flexDirection="column"
      flexSize="fill"
      width="full"
      maxWidth="workspace"
      centered
    >
      {children}
    </Box>
  );
}

export function FileViewPaneColumn({ children }: { children: ReactNode }) {
  return (
    <Box display="flex" flexDirection="column" flexSize="fill" height="full">
      {children}
    </Box>
  );
}

/** A list of fields beside a preview. On a phone it scrolls above it, so the preview stays near. */
export function FileViewFields({ children }: { children: ReactNode }) {
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- Box has no height for phones only
    <div className="flex min-h-0 flex-1 flex-col max-lg:max-h-[60dvh]">{children}</div>
  );
}

export function FileViewPane({
  title,
  toolbar,
  size = "half",
  children,
}: {
  title: ReactNode;
  toolbar?: ReactNode;
  /** How much of a phone's screen it takes: `half` leaves room for a second pane below it. */
  size?: "half" | "page";
  children: ReactNode;
}) {
  return (
    <Box display="flex" flexDirection="column" flexSize="fill" spacing="1u">
      <FileViewPaneLabel>{title}</FileViewPaneLabel>
      {/* oxlint-disable-next-line hyperlocalise/no-raw-html -- Box has no height for phones only */}
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          size === "half" ? "max-lg:min-h-[max(14rem,38dvh)]" : "max-lg:min-h-[max(14rem,65dvh)]",
        )}
      >
        <FileViewPage toolbar={toolbar}>{children}</FileViewPage>
      </div>
    </Box>
  );
}

function FileViewPaneLabel({ children }: { children: ReactNode }) {
  return (
    <Title tagName="h3" typographyRole="group-title" tone="subtle">
      {children}
    </Title>
  );
}

export function FileViewPage({ toolbar, children }: { toolbar?: ReactNode; children: ReactNode }) {
  return (
    <Box
      display="flex"
      flexDirection="column"
      flexSize="fill"
      overflow="hidden"
      background="surface"
      border="standard"
      borderRadius="large"
      shadow="resting"
    >
      {toolbar ? (
        <Box
          flexSize="fixed"
          border="bottom"
          borderTone="faint"
          background="faint"
          paddingX="1.5u"
          paddingY="0.5u"
        >
          <Row spacing="1u" alignY="center">
            {toolbar}
          </Row>
        </Box>
      ) : null}
      <Box flexSize="fill" overflow="scrollY">
        {children}
      </Box>
    </Box>
  );
}

export function FileViewPaneState({ children }: { children: ReactNode }) {
  return (
    <Box
      display="flex"
      height="full"
      minHeight="frame"
      flexSize="grow"
      alignX="center"
      alignY="center"
      padding="4u"
    >
      <Text size="small" tone="subtle" alignment="center">
        {children}
      </Text>
    </Box>
  );
}

/**
 * Says that a file is loading, over its pane. A file that loads quickly shows no spinner. When a
 * newer version loads, as after each save, it stands in the corner, not over what people read.
 */
export function FileViewLoading({ isNewerVersion = false }: { isNewerVersion?: boolean }) {
  return isNewerVersion ? (
    <div className="pointer-events-none absolute end-3 top-3 z-10 animate-skeleton-reveal rounded-full bg-background p-1.5 shadow-floating">
      <Spinner size="md" tone="subtle" />
    </div>
  ) : (
    <div className="pointer-events-none absolute inset-0 z-10 flex animate-skeleton-reveal items-center justify-center">
      <Spinner size="lg" tone="subtle" />
    </div>
  );
}

export function FileViewUnsupportedPreview() {
  return (
    <FileViewPaneState>
      <FormattedMessage {...showingFilesMessages.previewUnsupported} />
    </FileViewPaneState>
  );
}
