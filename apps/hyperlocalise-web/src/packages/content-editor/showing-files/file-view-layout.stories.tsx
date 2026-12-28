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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { LanguageRoute } from "@/components/ui/language";
import { Button } from "@/components/ui/button";
import { Text, Title } from "@/components/ui/typography";

import {
  FileViewFields,
  FileViewHeader,
  FileViewLoading,
  FileViewLocalePill,
  FileViewPage,
  FileViewPane,
  FileViewPaneColumn,
  FileViewPaneState,
  FileViewUnsupportedPreview,
  FileViewWorkspace,
  FileViewWorkspaceContent,
} from "./file-view-layout";

const meta = {
  title: "Packages/Content editor/Showing files/File View Layout",
  component: FileViewWorkspaceContent,
  args: { children: null },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof FileViewWorkspaceContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SideBySide: Story = {
  render: () => (
    <div className="flex h-screen flex-col">
      <FileViewHeader>
        <Title tagName="h2" typographyRole="group-title">
          onboarding/welcome.docx
        </Title>
        <FileViewLocalePill>
          <LanguageRoute source="en" targets={["de"]} show="code" />
        </FileViewLocalePill>
      </FileViewHeader>
      <FileViewWorkspace>
        <FileViewWorkspaceContent>
          <Columns spacing="3u" height="full" alignY="stretch" collapseBelow="large">
            <Column width="1/2">
              <FileViewPaneColumn>
                <FileViewPane title="Source (en)">
                  <Box padding="3u">
                    <Text>Welcome to the team.</Text>
                  </Box>
                </FileViewPane>
              </FileViewPaneColumn>
            </Column>
            <Column width="1/2">
              <FileViewPaneColumn>
                <FileViewPane title="Translation (de)">
                  <FileViewPaneState>No translation yet</FileViewPaneState>
                </FileViewPane>
              </FileViewPaneColumn>
            </Column>
          </Columns>
        </FileViewWorkspaceContent>
      </FileViewWorkspace>
    </div>
  ),
};

/** A page can have its own tools above the file. */
export const PageWithTools: Story = {
  render: () => (
    <FileViewWorkspaceContent>
      <FileViewPage
        toolbar={
          <Button size="xs" variant="ghost">
            Bold
          </Button>
        }
      >
        <Box padding="3u">
          <Text>Willkommen im Team.</Text>
        </Box>
      </FileViewPage>
    </FileViewWorkspaceContent>
  ),
};

export const NoPreview: Story = { render: () => <FileViewUnsupportedPreview /> };

export const Loading: Story = {
  render: () => (
    <div className="relative h-screen">
      <FileViewLoading />
    </div>
  ),
};

/** The version before it stays on screen. */
export const LoadingANewerVersion: Story = {
  render: () => (
    <div className="relative h-screen">
      <Box padding="3u">
        <Text>Willkommen im Team.</Text>
      </Box>
      <FileViewLoading isNewerVersion />
    </div>
  ),
};

/** On a phone the fields scroll above the preview. */
export const FieldsBesideAPreview: Story = {
  render: () => (
    <div className="flex h-screen flex-col">
      <FileViewWorkspace>
        <FileViewWorkspaceContent>
          <Columns spacing="3u" height="full" alignY="stretch" collapseBelow="large">
            <Column width="1/2">
              <FileViewFields>
                <Text>Welcome to the team.</Text>
              </FileViewFields>
            </Column>
            <Column width="1/2">
              <FileViewPaneColumn>
                <FileViewPane title="Translation (de)" size="page">
                  <FileViewPaneState>No translation yet</FileViewPaneState>
                </FileViewPane>
              </FileViewPaneColumn>
            </Column>
          </Columns>
        </FileViewWorkspaceContent>
      </FileViewWorkspace>
    </div>
  ),
};
