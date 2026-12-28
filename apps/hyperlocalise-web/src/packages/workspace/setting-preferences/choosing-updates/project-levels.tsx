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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SearchField } from "@/components/ui/search-field";
import { Section } from "@/components/ui/section";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Text } from "@/components/ui/typography";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";

import { projectLevelsMessages as messages } from "./project-levels.messages";

export type ProjectLevel = "all" | "mentions" | "muted";

export type ProjectWithLevel = {
  id: string;
  name: string;
  /** Without one, the project has the icon that its ID gives it. */
  icon?: ProjectIcon | null;
  level: ProjectLevel;
};

/** With more projects than this, the list can be searched. */
const SEARCH_FROM = 8;

/** How much someone hears of each project. */
export function ProjectLevels({
  projects,
  onChange,
}: {
  projects: readonly ProjectWithLevel[];
  onChange: (projectId: string, level: ProjectLevel) => void;
}) {
  const intl = useIntl();
  const [search, setSearch] = useState("");
  const words = search.trim().toLocaleLowerCase();
  const shown = projects.filter(({ name }) => name.toLocaleLowerCase().includes(words));

  return (
    <Section
      title={intl.formatMessage(messages.title)}
      description={intl.formatMessage(messages.description)}
    >
      <Rows spacing="1u">
        {projects.length > SEARCH_FROM ? (
          <SearchField
            value={search}
            onValueChange={setSearch}
            label={intl.formatMessage(messages.search)}
            placeholder={intl.formatMessage(messages.search)}
          />
        ) : null}
        {shown.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.nothingFound} />
          </Text>
        ) : (
          <ScrollArea maxHeight="screen" bleed="1u">
            <List variant="divided" density="compact">
              {shown.map(({ id, name, icon, level }) => (
                <ListItem key={id}>
                  <Box display="flex" flexWrap="wrap" alignY="center" spacing="1.5u">
                    <ProjectIconTile icon={resolveProjectIcon(icon, id)} />
                    <Box minWidth="0" flexSize="grow">
                      <Text size="small" weight="medium">
                        {name}
                      </Text>
                    </Box>
                    <SegmentedControl
                      aria-label={name}
                      size="compact"
                      value={level}
                      onValueChange={(next: ProjectLevel) => onChange(id, next)}
                    >
                      <SegmentedControlItem value="all">
                        <FormattedMessage {...messages.all} />
                      </SegmentedControlItem>
                      <SegmentedControlItem value="mentions">
                        <FormattedMessage {...messages.mentions} />
                      </SegmentedControlItem>
                      <SegmentedControlItem value="muted">
                        <FormattedMessage {...messages.muted} />
                      </SegmentedControlItem>
                    </SegmentedControl>
                  </Box>
                </ListItem>
              ))}
            </List>
          </ScrollArea>
        )}
      </Rows>
    </Section>
  );
}
