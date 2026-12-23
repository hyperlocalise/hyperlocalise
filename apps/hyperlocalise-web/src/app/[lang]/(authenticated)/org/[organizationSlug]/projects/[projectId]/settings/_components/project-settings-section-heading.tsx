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
import { IconTile } from "@/components/ui/icon-tile";
import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { TypographyP } from "@/components/ui/typography";

import { ProjectSectionTitle } from "../../_components/project-page-shell";
import { createElement } from "react";

export const projectSettingsSectionTones = {
  dew: "category-1",
  grove: "category-6",
  spruce: "category-4",
  beam: "category-5",
} as const;

export type ProjectSettingsSectionTone = keyof typeof projectSettingsSectionTones;

export function ProjectSettingsSectionHeading({
  icon,
  tone,
  title,
  description,
  actions,
}: {
  icon: Icon;
  tone: ProjectSettingsSectionTone;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Row
      spacing="1.5u"
      alignX="spaceBetween"
      alignY="start"
      wrap="wrap"
      constrainChildren={false}
      width="auto"
    >
      <Row spacing="1.5u" alignY="start" width="auto" minWidth="0">
        <IconTile tone={projectSettingsSectionTones[tone]}>
          {createElement(icon, { className: "size-4" })}
        </IconTile>
        <Rows spacing="0.5u" minWidth="0">
          <ProjectSectionTitle>{title}</ProjectSectionTitle>
          {description ? (
            <TypographyP size="small" tone="subtle">
              {description}
            </TypographyP>
          ) : null}
        </Rows>
      </Row>
      {actions}
    </Row>
  );
}
