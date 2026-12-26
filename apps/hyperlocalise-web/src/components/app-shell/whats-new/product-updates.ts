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
import {
  FilePdfIcon,
  NoteIcon,
  PaperclipIcon,
  ShieldCheckIcon,
  TextboxIcon,
} from "@phosphor-icons/react/ssr";
import type { MessageDescriptor } from "react-intl";

import { vendorHomePath } from "@/api/auth/vendor-access";
import {
  ActivityIcon,
  BranchesIcon,
  QaIcon,
  SyncIcon,
  TranslationMemoriesIcon,
  UrgentIcon,
} from "@/components/ui/app-icons";
import { supportsContentEditorAllFilesProvider } from "@/lib/projects/content-editor-all-files";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import type {
  ProductUpdate,
  UpdateAudience,
} from "@/packages/workspace/announcing-updates/product-update";

import { buildOrganizationPath, buildProjectPath } from "../navigation-config";
import { productUpdatesMessages as messages } from "./product-updates.messages";

/** Where an update can be used. The pages of a project open in the project the reader is in. */
type UpdatePlace =
  | "contentEditor"
  | "customFields"
  | "myJobs"
  | "jobs"
  | "sync"
  | "files"
  | "projectSettings";

export type WorkspaceUpdate = ProductUpdate & {
  place: UpdatePlace;
  audiences: readonly UpdateAudience[];
  /** The project page that carries a New mark in the menu. */
  newPage?: "sync";
};

const CONTRIBUTORS = ["translator", "vendor"] as const;
const PROJECT_OWNERS = ["manager", "developer"] as const;

/**
 * What the What's new list tells each kind of reader. Add an update on top when a release note
 * changes how someone works, in their words, and only for the people it changes something for. Take
 * out what is older than about two months: the release notes keep everything.
 */
export const PRODUCT_UPDATES: readonly WorkspaceUpdate[] = [
  {
    id: "custom-fields",
    publishedAt: "2026-12-26",
    icon: TextboxIcon,
    tone: "category-3",
    title: messages.customFieldsTitle,
    text: messages.customFieldsText,
    place: "customFields",
    audiences: ["manager"],
  },
  {
    id: "sample-checks",
    publishedAt: "2026-12-26",
    icon: QaIcon,
    tone: "category-3",
    title: messages.sampleCheckTitle,
    text: messages.sampleCheckText,
    place: "jobs",
    audiences: ["manager"],
  },
  {
    id: "sync-services",
    publishedAt: "2026-12-26",
    icon: SyncIcon,
    tone: "category-1",
    title: messages.syncServicesTitle,
    text: messages.syncServicesText,
    place: "sync",
    audiences: PROJECT_OWNERS,
    newPage: "sync",
  },
  {
    id: "deliver-after-reviews",
    publishedAt: "2026-12-26",
    icon: ShieldCheckIcon,
    tone: "category-2",
    title: messages.deliverTitle,
    text: messages.deliverText,
    place: "projectSettings",
    audiences: PROJECT_OWNERS,
  },
  {
    id: "repository-syncs",
    publishedAt: "2026-12-26",
    icon: BranchesIcon,
    tone: "category-5",
    title: messages.repositorySyncsTitle,
    text: messages.repositorySyncsText,
    place: "sync",
    audiences: PROJECT_OWNERS,
  },
  {
    id: "show-changes",
    publishedAt: "2026-12-26",
    icon: ActivityIcon,
    tone: "category-1",
    title: messages.showChangesTitle,
    text: messages.showChangesText,
    place: "contentEditor",
    audiences: CONTRIBUTORS,
  },
  {
    id: "memory-matches",
    publishedAt: "2026-12-26",
    icon: TranslationMemoriesIcon,
    tone: "category-2",
    title: messages.memoryTitle,
    text: messages.memoryText,
    place: "contentEditor",
    audiences: CONTRIBUTORS,
  },
  {
    id: "scanned-pdfs",
    publishedAt: "2026-12-26",
    icon: FilePdfIcon,
    tone: "category-4",
    title: messages.scannedPdfsTitle,
    text: messages.scannedPdfsText,
    place: "files",
    audiences: PROJECT_OWNERS,
  },
  {
    id: "manager-notes",
    publishedAt: "2026-12-26",
    icon: NoteIcon,
    tone: "category-4",
    title: messages.managerNotesTitle,
    text: messages.managerNotesText,
    place: "jobs",
    audiences: ["manager"],
  },
  {
    id: "urgent-jobs",
    publishedAt: "2026-12-26",
    icon: UrgentIcon,
    tone: "destructive",
    title: messages.urgentTitle,
    text: messages.urgentManagerText,
    place: "jobs",
    audiences: ["manager"],
  },
  {
    id: "urgent-work",
    publishedAt: "2026-12-26",
    icon: UrgentIcon,
    tone: "destructive",
    title: messages.urgentTitle,
    text: messages.urgentContributorText,
    place: "myJobs",
    audiences: CONTRIBUTORS,
  },
  {
    id: "reference-files",
    publishedAt: "2026-12-26",
    icon: PaperclipIcon,
    tone: "category-5",
    title: messages.referenceFilesTitle,
    text: messages.referenceFilesText,
    place: "myJobs",
    audiences: CONTRIBUTORS,
  },
  {
    id: "spelling-languages",
    publishedAt: "2026-12-26",
    icon: QaIcon,
    tone: "category-3",
    title: messages.spellingTitle,
    text: messages.spellingText,
    place: "contentEditor",
    audiences: CONTRIBUTORS,
  },
];

export function updatesForAudience(audience: UpdateAudience) {
  return PRODUCT_UPDATES.filter((update) => update.audiences.includes(audience));
}

/**
 * The link of an update. Outside a project, or in one from another TMS that lacks the page, it leads
 * to where the reader finds one: their jobs, or the projects.
 */
export function linkOfUpdate(
  place: UpdatePlace,
  {
    organizationSlug,
    projectId,
    audience,
  }: { organizationSlug: string; projectId: string | null; audience: UpdateAudience },
): { href: string; action: MessageDescriptor } {
  // The only pages of a vendor are their tasks.
  if (audience === "vendor") {
    return { href: vendorHomePath(organizationSlug), action: messages.openMyJobs };
  }
  const myJobs = {
    href: buildOrganizationPath(organizationSlug, "my-jobs"),
    action: messages.openMyJobs,
  };
  if (place === "myJobs") return myJobs;
  if (place === "jobs") {
    return { href: buildOrganizationPath(organizationSlug, "jobs"), action: messages.openJobs };
  }
  if (place === "customFields") {
    return {
      href: buildOrganizationPath(organizationSlug, "settings/custom-fields"),
      action: messages.openCustomFields,
    };
  }

  const provider = projectId ? (parseProviderProjectId(projectId)?.providerKind ?? null) : null;
  if (place === "contentEditor") {
    return projectId && supportsContentEditorAllFilesProvider(provider)
      ? {
          href: buildProjectPath(organizationSlug, projectId, "strings"),
          action: messages.openContentEditor,
        }
      : myJobs;
  }
  if (!projectId || provider) {
    return {
      href: buildOrganizationPath(organizationSlug, "projects"),
      action: messages.openProjects,
    };
  }
  switch (place) {
    case "sync":
      return {
        href: buildProjectPath(organizationSlug, projectId, "sync"),
        action: messages.openSync,
      };
    case "files":
      return {
        href: buildProjectPath(organizationSlug, projectId, "files"),
        action: messages.openFiles,
      };
    case "projectSettings":
      return {
        href: buildProjectPath(organizationSlug, projectId, "settings"),
        action: messages.openProjectSettings,
      };
  }
}
