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
import type { schema } from "@/lib/database/client";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { isTranslationSourceDestination } from "@/lib/projects/files/translation-as-source";
import {
  getTranslationAsSourceDestinationFile,
  translationAsSourceDestinationPath,
} from "@/lib/projects/files/translation-as-source-destination";
import {
  listTranslationAsSourceReceipts,
  listTranslationAsSourceSends,
} from "@/lib/projects/files/translation-as-source-sends";
import { getRepositorySourceFileByPath } from "@/lib/projects/translations/project-translation-service";

type ProjectRow = typeof schema.projects.$inferSelect;

/** The project whose files are sent, and the projects the person asking can open. */
type SendingProject = {
  project: ProjectRow;
  /** No other project is named, so a person learns of none they cannot open. */
  visibleProjects: readonly ProjectRow[];
};

/** The projects a translation of this project's files can be sent to. */
export function translationSourceDestinations({ project, visibleProjects }: SendingProject) {
  return visibleProjects
    .filter((candidate) => isTranslationSourceDestination(project, candidate))
    .map((candidate) => ({
      id: candidate.id,
      name: candidate.name,
      icon: candidate.icon,
      sourceLocale: candidate.sourceLocale as string,
      keepsApprovedOnSourceChange: candidate.approvedTranslationsOnSourceChange !== "needs_review",
    }));
}

/**
 * The last send of each file to each project that could take a send now, which keeps the search to
 * a few projects.
 */
export async function translationSourceSends({ project, visibleProjects }: SendingProject) {
  const projectNames = new Map(
    visibleProjects
      .filter((candidate) => isTranslationSourceDestination(project, candidate))
      .map((candidate) => [candidate.id, candidate.name]),
  );
  const sends = await listTranslationAsSourceSends({
    organizationId: project.organizationId,
    projectId: project.id,
    destinationProjectIds: [...projectNames.keys()],
  });
  return sends.map((send) => ({
    sourcePath: send.sourcePath,
    destinationProjectId: send.destinationProjectId,
    destinationProjectName: projectNames.get(send.destinationProjectId) ?? "",
    locale: send.locale,
    sentAt: send.sentAt.toISOString(),
    changedSinceSent: send.changedSinceSent,
    replacedInDestination: send.replacedInDestination,
  }));
}

/** This project's files that another project sent here. */
export async function translationSourceReceipts({ project, visibleProjects }: SendingProject) {
  const receipts = await listTranslationAsSourceReceipts({
    organizationId: project.organizationId,
    projectId: project.id,
  });
  const projectNames = new Map(
    visibleProjects.map((candidate) => [candidate.id, candidate.name] as const),
  );
  return receipts.map((receipt) => ({
    sourcePath: receipt.sourcePath,
    fromProjectName: projectNames.get(receipt.fromProjectId) ?? null,
    locale: receipt.locale,
    receivedAt: receipt.receivedAt.toISOString(),
    replaced: receipt.replaced
      ? {
          addedAt: receipt.replaced.addedAt.toISOString(),
          addedBy: receipt.replaced.addedBy,
        }
      : null,
    sentAutomatically: receipt.sentAutomatically,
  }));
}

/**
 * What a send of `sourcePath` would replace in the other project, so the person sees it before
 * sending. Null when this project has no such file.
 */
export async function translationSourceDestinationFile(input: {
  sourceProject: ProjectRow;
  destinationProject: ProjectRow;
  sourcePath: string;
  /** Another project's name, or null when the person cannot open it. */
  visibleProjectName: (projectId: string) => Promise<string | null>;
}) {
  const { sourceProject, destinationProject } = input;
  const { organizationId } = sourceProject;
  const sourceFile = await getRepositorySourceFileByPath({
    organizationId,
    projectId: sourceProject.id,
    sourcePath: input.sourcePath,
    branchName: DEFAULT_PROJECT_BRANCH_NAME,
  });
  if (!sourceFile) {
    return null;
  }

  const path = translationAsSourceDestinationPath(sourceFile.sourcePath, {
    sourceLocale: sourceProject.sourceLocale,
    locale: destinationProject.sourceLocale ?? "",
  });
  const file = await getTranslationAsSourceDestinationFile({
    organizationId,
    destinationProjectId: destinationProject.id,
    destinationPath: path,
    repositorySourceFileId: sourceFile.id,
  });
  if (file.state === "empty" || file.state === "sent_from_here") {
    return { state: file.state, path, addedAt: null };
  }
  const { versionId } = file;
  const addedAt = file.addedAt.toISOString();
  if (file.state === "from_sync") {
    return { state: file.state, path, addedAt, versionId };
  }
  const { sentFrom } = file;
  const thisProject = sentFrom?.projectId === sourceProject.id;
  return {
    state: file.state,
    path,
    addedAt,
    versionId,
    addedBy: file.addedBy,
    sentFrom: sentFrom
      ? {
          thisProject,
          projectName: thisProject
            ? sourceProject.name
            : await input.visibleProjectName(sentFrom.projectId),
          sourcePath: sentFrom.sourcePath,
        }
      : null,
  };
}
