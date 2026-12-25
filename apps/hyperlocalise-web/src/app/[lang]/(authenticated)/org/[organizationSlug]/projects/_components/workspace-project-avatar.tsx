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
import type { ComponentProps, ReactNode } from "react";

import { TmsProviderBrandMark } from "@/lib/providers/shared/tms-provider-brand-mark";
import { ProjectAvatar } from "@/packages/projects/tracking-projects/project-avatar";

/** The small logo of a TMS that sits on a project's icon. */
export function renderProjectProviderMark(providerKind: string): ReactNode {
  return (
    <TmsProviderBrandMark
      providerKind={providerKind}
      compact
      colored
      className="size-4 rounded-md border-0 bg-transparent p-0"
    />
  );
}

/** A project's logo or icon, marked with the TMS it comes from. */
export function WorkspaceProjectAvatar({
  project,
}: {
  project: ComponentProps<typeof ProjectAvatar>["project"] & {
    source: "native" | "external_tms";
    externalProviderKind: string | null;
  };
}) {
  return (
    <ProjectAvatar
      project={project}
      providerMark={
        project.source === "external_tms" && project.externalProviderKind
          ? renderProjectProviderMark(project.externalProviderKind)
          : undefined
      }
    />
  );
}
