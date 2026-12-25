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
import { UsersThreeIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { identityInitials } from "@/lib/primitives/identity-visuals";
import { ProjectSettingsSectionHeading } from "@/packages/projects/editing-project-settings/project-settings-section-heading";

import { ProjectAccessLanguages, ProjectAccessPathList } from "./project-access-path";
import type { ProjectAccessPerson } from "./project-sharing";
import { projectPeoplePanelMessages as messages } from "./project-sharing.messages";

function accessPersonName(person: ProjectAccessPerson): string {
  const fullName = [person.firstName, person.lastName]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(" ");
  return fullName || person.email;
}

/** Everyone who can see the project, and how: role, owning team, or a share. */
export function ProjectAccessPeopleSection({
  people,
  isPending,
  error,
}: {
  people: ProjectAccessPerson[] | undefined;
  isPending: boolean;
  error: string | null;
}) {
  const intl = useIntl();
  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <ProjectSettingsSectionHeading
        icon={UsersThreeIcon}
        tone="grove"
        title={<FormattedMessage {...messages.everyoneTitle} />}
        description={<FormattedMessage {...messages.everyoneDescription} />}
        actions={
          people ? (
            <Badge variant="secondary">
              <FormattedMessage {...messages.everyoneCount} values={{ count: people.length }} />
            </Badge>
          ) : undefined
        }
      />
      {isPending ? (
        <Box display="flex" alignX="center" paddingY="3u">
          <Spinner />
        </Box>
      ) : error || !people ? (
        <Text size="small" tone="critical">
          {error}
        </Text>
      ) : (
        <Table
          frame="card"
          stackBelow="medium"
          aria-label={intl.formatMessage(messages.everyoneTitle)}
        >
          <TableHeader background="muted">
            <TableRow>
              <TableHead>
                <FormattedMessage {...messages.columnPerson} />
              </TableHead>
              <TableHead width="wide">
                <FormattedMessage {...messages.columnAccessThrough} />
              </TableHead>
              <TableHead width="medium">
                <FormattedMessage {...messages.columnLanguages} />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.map((person) => (
              <TableRow key={person.workosUserId}>
                <TableRowHeader weight="regular">
                  <Row spacing="1u" alignY="center" width="auto" minWidth="0">
                    <Avatar size="md">
                      {person.avatarUrl ? (
                        <AvatarImage src={person.avatarUrl} alt={accessPersonName(person)} />
                      ) : null}
                      <AvatarFallback identity={person.workosUserId}>
                        {identityInitials(accessPersonName(person))}
                      </AvatarFallback>
                    </Avatar>
                    <Rows spacing="0.25u" minWidth="0">
                      <Text tagName="span" lineClamp={1} size="small" weight="medium">
                        {accessPersonName(person)}
                      </Text>
                      {accessPersonName(person) !== person.email ? (
                        <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
                          {person.email}
                        </Text>
                      ) : null}
                    </Rows>
                  </Row>
                </TableRowHeader>
                <TableCell label={<FormattedMessage {...messages.columnAccessThrough} />}>
                  <ProjectAccessPathList paths={person.access} />
                </TableCell>
                <TableCell label={<FormattedMessage {...messages.columnLanguages} />}>
                  <ProjectAccessLanguages paths={person.access} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Box>
  );
}
