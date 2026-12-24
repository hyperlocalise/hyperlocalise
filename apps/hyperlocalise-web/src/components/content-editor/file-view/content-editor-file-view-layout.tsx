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
import { Text, Title } from "@/components/ui/typography";

import { contentEditorFileViewMessages } from "./content-editor-file-view.messages";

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

export function FileViewWorkspace({ children }: { children: ReactNode }) {
  return (
    <Box
      display="flex"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      overflow="hidden"
      background="faint"
    >
      <Box
        display="flex"
        minHeight="0"
        flexSize="grow"
        flexDirection="column"
        padding={{ base: "2u", large: "3u" }}
      >
        {children}
      </Box>
    </Box>
  );
}

export function FileViewWorkspaceContent({
  layout,
  children,
}: {
  /** `wide` is a single pane that fills the width two split panes would take. */
  layout: "split" | "single" | "wide";
  children: ReactNode;
}) {
  return (
    <Box
      display="flex"
      flexDirection="column"
      flexSize="fill"
      width="full"
      maxWidth={layout === "single" ? "article" : "workspace"}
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

export function FileViewPane({
  title,
  toolbar,
  children,
}: {
  title: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Box display="flex" flexDirection="column" flexSize="fill" spacing="1u">
      <FileViewPaneLabel>{title}</FileViewPaneLabel>
      <FileViewPage toolbar={toolbar}>{children}</FileViewPage>
    </Box>
  );
}

function FileViewPaneLabel({ children }: { children: ReactNode }) {
  return (
    <Title tagName="h3" size="xxsmall" weight="medium" tone="subtle">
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
          paddingY="0.75u"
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

export function FileViewUnsupportedPreview() {
  return (
    <FileViewPaneState>
      <FormattedMessage {...contentEditorFileViewMessages.previewUnsupported} />
    </FileViewPaneState>
  );
}
