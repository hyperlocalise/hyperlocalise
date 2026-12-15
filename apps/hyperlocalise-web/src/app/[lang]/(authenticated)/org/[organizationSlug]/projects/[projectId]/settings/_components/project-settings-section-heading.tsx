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
import type { ReactNode } from "react";

import { TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { ProjectSectionTitle } from "../../_components/project-page-shell";
import type { Icon } from "../../../../_components/workspace-resource-shared";
import { createElement } from "react";

export const projectSettingsSectionTones = {
  dew: "bg-category-1-muted text-category-1",
  grove: "bg-category-6-muted text-category-6",
  spruce: "bg-category-4-muted text-category-4",
  beam: "bg-category-5-muted text-category-5",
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
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span
          data-slot="project-settings-section-icon"
          data-tone={tone}
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-md",
            projectSettingsSectionTones[tone],
          )}
          aria-hidden
        >
          {createElement(icon, { className: "size-4" })}
        </span>
        <div className="min-w-0">
          <ProjectSectionTitle>{title}</ProjectSectionTitle>
          {description ? (
            <TypographyP className="mt-1" size="small" tone="subtle">
              {description}
            </TypographyP>
          ) : null}
        </div>
      </div>
      {actions}
    </div>
  );
}
