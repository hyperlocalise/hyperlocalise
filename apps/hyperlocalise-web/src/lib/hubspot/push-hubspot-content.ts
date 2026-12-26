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
import { and, eq, inArray } from "drizzle-orm";

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import {
  getLatestRepositorySourceFileVersion,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { applyHtmlIngestTranslations } from "@/lib/projects/files/html-ingest-entries";
import { waitsForApproval, type SyncPush } from "@/lib/projects/content-sync/sync-push";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";

import {
  applyApprovedHubspotHtmlTranslations,
  applyApprovedHubspotTranslations,
  buildHubspotEmailRemoteEnvelopeHtml,
} from "./apply-approved-translations";
import { buildBlogPostHtmlDocument } from "./blog-post-files";
import type {
  HubspotBlogRecord,
  HubspotContentClient,
  HubspotEmailRecord,
  HubspotFormRecord,
} from "./client";
import { isHubspotNotFound } from "./client-errors";
import { isHubspotSupportedResourceKind, type HubspotResourceKind } from "./constants";
import { loadHubspotAutomationClient } from "./credentials";
import {
  applyBlogContentDocument,
  applyEmailDocument,
  countMissingEmailBlocks,
  countUnplacedBlogTexts,
  applyFormDocument,
  buildBlogContentDocument,
  buildBlogDocument,
  buildEmailDocument,
  buildFormDocument,
  extractEmailStyleSettings,
  flattenHubspotDocument,
  readBlogDocument,
  readEmailHtmlDocument,
  readHubspotStringTree,
  serializeHubspotDocument,
  type HubspotJson,
  type HubspotStringTree,
} from "./document";
import { hashHubspotContent } from "./document-hash";
import { isHubspotRemoteCopyEmpty } from "./remote-copy";
import { isNewEditorForm, newEditorFormPushWarning } from "./form-definition";
import { withCopyGroupKeys, withSourceGroupKeys } from "./form-groups";
import { formDefinitionForWrite } from "./form-write";
import {
  decideHubspotPushLocaleAction,
  DEFAULT_HUBSPOT_EXISTING_TRANSLATION_POLICY,
  isHubspotExistingTranslationPolicy,
  shouldSkipHubspotRemoteNewerCopy,
} from "./existing-translation-policy";
import { readHubspotDocumentJson } from "./import-hubspot-content";
import {
  blogDraftFieldsFromPostHtml,
  blogPostPushName,
  isHubspotBlogBundleSourcePath,
  loadHubspotBlogApprovedPrefilled,
  loadHubspotBlogPostHtml,
} from "./blog-post-bundle";
import { hubspotSeedHash } from "./seed-hubspot-translations";
import { parseHubspotBlogFolderPath } from "./source-path";
import {
  assignHubspotLocales,
  findBlogLanguageVariation,
  HUBSPOT_BLOG_LANGUAGE_HINT,
  hubspotCopyName,
  isMissingBlogLanguageMessage,
  mapProjectLocaleToHubspot,
} from "./locale";

const logger = createLogger("push-hubspot-content");

export type PushHubspotContentResult = {
  pushedLocales: number;
  skippedLocales: number;
  failedLocales: number;
  itemsProcessed: number;
  warnings: string[];
};

export function readHubspotPushSourcePaths(
  inputSnapshot: Record<string, unknown> | null | undefined,
): string[] | undefined {
  const raw = inputSnapshot?.sourcePaths;
  if (!Array.isArray(raw)) {
    return undefined;
  }
  return raw.filter(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
}

function resolvePushLocales(input: {
  automation: WorkspaceAutomationRecord;
  projectTargetLocales: readonly string[];
  sourceLocale: string;
}): string[] {
  const createJob = input.automation.toolConfig.createNativeTmsJob;
  const configured =
    createJob?.useProjectTargetLocales === false && createJob?.targetLocales?.length
      ? createJob.targetLocales
      : [...input.projectTargetLocales];
  return configured
    .map((locale) => locale.trim())
    .filter((locale) => locale && locale.toLowerCase() !== input.sourceLocale.toLowerCase());
}

async function loadSourceText(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
}): Promise<string | null> {
  const latest = await getLatestRepositorySourceFileVersion(input);
  if (!latest) {
    return null;
  }
  const stored = await getStoredFileContent({
    organizationId: input.organizationId,
    projectId: input.projectId,
    fileId: latest.storedFileId,
  });
  return stored.content.toString("utf8");
}

/** Remembers a copy as soon as it exists, so that the next push fills it if this one fails. */
async function rememberNewCopy(id: string, localeCopyIds: Record<string, string>): Promise<void> {
  await db
    .update(schema.hubspotContentSyncStates)
    .set({ localeCopyIds, updatedAt: new Date() })
    .where(eq(schema.hubspotContentSyncStates.id, id));
}

async function rememberPush(input: {
  id: string;
  localeCopyIds: Record<string, string>;
  lastPushContentHash: Record<string, string>;
  importedTranslationHashes: Record<string, string>;
  localeCopyUpdatedAt: Record<string, string>;
}): Promise<void> {
  await db
    .update(schema.hubspotContentSyncStates)
    .set({
      localeCopyIds: input.localeCopyIds,
      lastPushContentHash: input.lastPushContentHash,
      importedTranslationHashes: input.importedTranslationHashes,
      localeCopyUpdatedAt: input.localeCopyUpdatedAt,
      lastPushedAt: new Date(),
      status: "active",
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.hubspotContentSyncStates.id, input.id));
}

async function markPushFailed(id: string, message: string): Promise<void> {
  await db
    .update(schema.hubspotContentSyncStates)
    .set({
      status: "push_failed",
      lastError: { message },
      updatedAt: new Date(),
    })
    .where(eq(schema.hubspotContentSyncStates.id, id));
}

async function findNamedCopy(input: {
  client: HubspotContentClient;
  kind: HubspotResourceKind;
  copyName: string;
}): Promise<string | null> {
  if (input.kind === "email") {
    const emails = await input.client.listEmails();
    return emails.find((item) => item.name === input.copyName)?.id ?? null;
  }
  if (input.kind === "form") {
    const forms = await input.client.listForms();
    return forms.find((item) => item.name === input.copyName)?.id ?? null;
  }
  const posts = await input.client.listBlogPosts();
  return posts.find((item) => item.name === input.copyName)?.id ?? null;
}

type RemoteCopy = {
  email: HubspotEmailRecord | null;
  form: HubspotFormRecord | null;
  blog: HubspotBlogRecord | null;
};

const NO_REMOTE_COPY: RemoteCopy = { email: null, form: null, blog: null };

/** The copy as HubSpot has it, or null when somebody deleted it there. */
async function readRemoteCopy(
  client: HubspotContentClient,
  kind: HubspotResourceKind,
  copyId: string,
): Promise<RemoteCopy | null> {
  try {
    if (kind === "email") {
      return { ...NO_REMOTE_COPY, email: await client.getEmail(copyId) };
    }
    if (kind === "form") {
      return { ...NO_REMOTE_COPY, form: await client.getForm(copyId) };
    }
    return { ...NO_REMOTE_COPY, blog: await client.getBlogPost(copyId) };
  } catch (error) {
    if (isHubspotNotFound(error)) {
      return null;
    }
    throw error;
  }
}

function copyUpdatedAt(copy: RemoteCopy | null): string | null {
  return (copy?.email ?? copy?.form ?? copy?.blog)?.updatedAt ?? null;
}

function translatedEmailPayload(input: {
  sourceFileContent: string;
  sourceJson: { [key: string]: HubspotJson } | null;
  approved: Record<string, string>;
  remote: HubspotEmailRecord | null;
}): { tree: HubspotStringTree; styleSettings?: HubspotJson; content: string } {
  if (input.sourceJson) {
    const tree = applyApprovedHubspotTranslations({
      source: readHubspotStringTree(input.sourceJson),
      remote: input.remote
        ? buildEmailDocument({
            subject: input.remote.subject,
            widgets: input.remote.widgets,
          })
        : null,
      approved: input.approved,
    });
    return {
      tree,
      styleSettings: input.remote?.styleSettings,
      content: serializeHubspotDocument(tree),
    };
  }
  const remoteHtml = input.remote
    ? buildHubspotEmailRemoteEnvelopeHtml({
        storedEnvelopeHtml: input.sourceFileContent,
        remote: input.remote,
      })
    : null;
  const translatedHtml = applyApprovedHubspotHtmlTranslations({
    storedEnvelopeHtml: input.sourceFileContent,
    remoteEnvelopeHtml: remoteHtml,
    approved: input.approved,
  });
  return {
    tree: readEmailHtmlDocument(translatedHtml),
    styleSettings: extractEmailStyleSettings(translatedHtml),
    content: translatedHtml,
  };
}

function translatedFormTree(input: {
  sourceJson: { [key: string]: HubspotJson };
  approved: Record<string, string>;
  source: HubspotFormRecord | null;
  remote: HubspotFormRecord | null;
}): HubspotStringTree {
  const imported = readHubspotStringTree(input.sourceJson);
  const copy = input.remote?.definition;
  const source = input.source?.definition;
  return applyApprovedHubspotTranslations({
    source: imported,
    remote:
      copy && source
        ? withSourceGroupKeys(buildFormDocument(copy), { source, copy, imported })
        : null,
    approved: input.approved,
  });
}

/** Texts of a form that a copy got no place for. Visual steps never have one in a copy. */
function countMissingFormTexts(copyTree: HubspotStringTree, sourceTree: HubspotStringTree): number {
  const { elements: _elements, ...wanted } = sourceTree;
  const written = flattenHubspotDocument(copyTree);
  return Object.keys(flattenHubspotDocument(wanted)).filter((key) => !(key in written)).length;
}

function missingTextsWarning(label: string, count: number): string {
  return `${label}: the copy in HubSpot lacks ${count} ${count === 1 ? "text" : "texts"} of the source. Add what is missing there, or delete the copy, then push again.`;
}

/** A push makes an empty post first. When the push stops there, the post has no sections to fill. */
function isUnfilledPost(post: HubspotBlogRecord): boolean {
  return ![post.htmlTitle, post.metaDescription, post.postBody].some((text) => text.trim());
}

function translatedBlogPayload(input: {
  sourceFileContent: string;
  sourceJson: { [key: string]: HubspotJson } | null;
  blogPostHtml: string | null;
  approved: Record<string, string>;
  remote: HubspotBlogRecord | null;
}): {
  tree: HubspotStringTree | null;
  htmlTitle?: string;
  metaDescription?: string;
  postBody?: string;
  content: string;
} {
  if (input.blogPostHtml) {
    const remoteHtml = input.remote ? buildBlogPostHtmlDocument(input.remote, "") : null;
    const translatedHtml = applyApprovedHubspotHtmlTranslations({
      storedEnvelopeHtml: input.blogPostHtml,
      remoteEnvelopeHtml: remoteHtml,
      approved: input.approved,
    });
    return { tree: readEmailHtmlDocument(translatedHtml), content: translatedHtml };
  }
  if (input.sourceJson) {
    const tree = applyApprovedHubspotTranslations({
      source: readHubspotStringTree(input.sourceJson),
      remote: input.remote ? buildBlogContentDocument(input.remote) : null,
      approved: input.approved,
    });
    return { tree, content: serializeHubspotDocument(tree) };
  }
  const remoteHtml = input.remote
    ? buildBlogDocument({
        htmlTitle: input.remote.htmlTitle,
        metaDescription: input.remote.metaDescription,
        postBody: input.remote.postBody,
      })
    : null;
  const translatedHtml = applyHtmlIngestTranslations(
    remoteHtml ?? input.sourceFileContent,
    input.approved,
  );
  const blog = readBlogDocument(translatedHtml);
  return {
    tree: null,
    htmlTitle: blog.htmlTitle,
    metaDescription: blog.metaDescription,
    postBody: blog.postBody,
    content: translatedHtml,
  };
}

export async function runPushHubspotContent(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  sourcePaths?: string[];
  /** Set when a sync runs the push. */
  sync?: SyncPush;
  client?: HubspotContentClient;
}): Promise<PushHubspotContentResult> {
  const hubspot = input.automation.toolConfig.hubspot;
  if (!hubspot?.enabled || !hubspot.workosUserId) {
    throw new Error("hubspot_not_configured");
  }
  const projectId = input.automation.projectId?.trim();
  if (!projectId) {
    throw new Error("hubspot_project_required");
  }

  let client = input.client;
  if (!client) {
    const loaded = await loadHubspotAutomationClient({
      localOrganizationId: input.organizationId,
      workosUserId: hubspot.workosUserId,
    });
    if (isErr(loaded)) {
      throw new Error(loaded.error.code);
    }
    client = loaded.value.client;
  }

  const [project] = await db
    .select({
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!project) {
    throw new Error("hubspot_project_required");
  }

  const sourceLocale = hubspot.sourceLocale?.trim() || project.sourceLocale?.trim() || "en";
  const locales = resolvePushLocales({
    automation: input.automation,
    projectTargetLocales: project.targetLocales ?? [],
    sourceLocale,
  });

  const filters = [
    eq(schema.hubspotContentSyncStates.organizationId, input.organizationId),
    eq(schema.hubspotContentSyncStates.automationId, input.automation.id),
    inArray(schema.hubspotContentSyncStates.status, ["active", "push_failed"]),
  ];
  if (input.sourcePaths && input.sourcePaths.length > 0) {
    filters.push(inArray(schema.hubspotContentSyncStates.sourcePath, input.sourcePaths));
  }
  const saved = await db
    .select()
    .from(schema.hubspotContentSyncStates)
    .where(and(...filters));
  // What was taken out of a sync isn't sent any more.
  const chosen = new Set([...hubspot.emailIds, ...hubspot.formIds, ...hubspot.blogPostIds]);
  const mappings = input.sync ? saved.filter(({ sourceId }) => chosen.has(sourceId)) : saved;

  const result: PushHubspotContentResult = {
    pushedLocales: 0,
    skippedLocales: 0,
    failedLocales: 0,
    itemsProcessed: mappings.length,
    warnings: [],
  };
  const pushWarning = (message: string) => {
    if (result.warnings.length < 20 && !result.warnings.includes(message)) {
      result.warnings.push(message);
    }
  };
  const translationService = new ProjectTranslationService();
  const policy = isHubspotExistingTranslationPolicy(hubspot.existingTranslationPolicy)
    ? hubspot.existingTranslationPolicy
    : DEFAULT_HUBSPOT_EXISTING_TRANSLATION_POLICY;
  const warnedNewEditorForms = new Set<string>();
  for (const mapping of mappings) {
    if (!isHubspotSupportedResourceKind(mapping.resourceKind)) {
      continue;
    }
    const assignment = assignHubspotLocales(locales, mapping.resourceKind);
    for (const locale of assignment.unmapped) {
      input.sync?.onSkipped("locale_unmapped", locale);
      pushWarning(`${mapping.resourceKind}: ${locale} has no HubSpot language code`);
    }
    for (const collision of assignment.collisions) {
      pushWarning(
        `${mapping.resourceKind}: ${collision.locale} uses the same HubSpot code as ${collision.keptLocale} (${collision.code})`,
      );
    }
    const label = mapping.sourceName || mapping.sourcePath;
    const blogPostId =
      mapping.resourceKind === "blog" && isHubspotBlogBundleSourcePath(mapping.sourcePath)
        ? parseHubspotBlogFolderPath(mapping.sourcePath)
        : null;
    const blogPostHtml = blogPostId
      ? await loadHubspotBlogPostHtml({
          organizationId: input.organizationId,
          projectId,
          postId: blogPostId,
        })
      : null;
    const sourceFileContent: string = blogPostId
      ? (blogPostHtml ?? "")
      : ((await loadSourceText({
          organizationId: input.organizationId,
          projectId,
          sourcePath: mapping.sourcePath,
        })) ?? "");
    if (blogPostId) {
      if (!blogPostHtml?.trim()) {
        result.failedLocales += locales.length;
        pushWarning(`${label}: no imported blog post.html`);
        continue;
      }
    } else if (!sourceFileContent) {
      result.failedLocales += locales.length;
      pushWarning(`${label}: no imported source file`);
      continue;
    }
    const localeCopyIds = { ...mapping.localeCopyIds };
    const pushHashes = { ...mapping.lastPushContentHash };
    const importedHashes = { ...mapping.importedTranslationHashes };
    const copyUpdatedTimes = { ...mapping.localeCopyUpdatedAt };
    const blogSummaries = mapping.resourceKind === "blog" ? await client.listBlogPosts() : [];

    for (const { locale, code } of assignment.mapped) {
      try {
        const approved = blogPostId
          ? await loadHubspotBlogApprovedPrefilled({
              translationService,
              organizationId: input.organizationId,
              projectId,
              postId: blogPostId,
              targetLocale: locale,
            })
          : await translationService.loadAsPrefilledEntries({
              organizationId: input.organizationId,
              projectId,
              sourcePath: mapping.sourcePath,
              targetLocale: locale,
              approvedTranslationsOnly: true,
              readyTranslationsOnly: true,
            });
        if (
          waitsForApproval(input.sync, approved, locale) ||
          approved.translatedKeyCount === 0 ||
          approved.loadedKeyCount === 0
        ) {
          result.skippedLocales += 1;
          continue;
        }
        const sourceJson = blogPostId ? null : readHubspotDocumentJson(sourceFileContent);
        const copyName = hubspotCopyName(mapping.sourceName, locale);
        const hubspotCode = mapProjectLocaleToHubspot(locale, mapping.resourceKind) ?? code;
        const findCopy = async () =>
          (await findNamedCopy({ client, kind: mapping.resourceKind, copyName })) ??
          (mapping.resourceKind === "blog"
            ? findBlogLanguageVariation(blogSummaries, mapping.sourceId, hubspotCode)
            : null);
        const ownCopyId = localeCopyIds[locale];
        let copyId: string | null = ownCopyId ?? (await findCopy());
        let remote = copyId ? await readRemoteCopy(client, mapping.resourceKind, copyId) : null;
        if (ownCopyId && !remote) {
          copyId = await findCopy();
          remote = copyId ? await readRemoteCopy(client, mapping.resourceKind, copyId) : null;
        }
        if (!remote) {
          copyId = null;
        }
        if (
          remote?.blog &&
          copyId === ownCopyId &&
          !pushHashes[locale] &&
          !importedHashes[locale] &&
          isUnfilledPost(remote.blog)
        ) {
          remote = null;
        }
        const { email: remoteEmail, form: remoteForm, blog: remoteBlog } = remote ?? NO_REMOTE_COPY;
        const sourceForm = remoteForm ? await client.getForm(mapping.sourceId) : null;
        const remoteEmpty =
          copyId == null || !remote
            ? true
            : await isHubspotRemoteCopyEmpty({
                client,
                kind: mapping.resourceKind,
                copyId,
                sourceText: sourceFileContent,
                sourceJson,
                blogPostHtml: blogPostId ? blogPostHtml : undefined,
              });
        const translate = (texts: Record<string, string>) => ({
          emailPayload:
            mapping.resourceKind === "email"
              ? translatedEmailPayload({
                  sourceFileContent,
                  sourceJson,
                  approved: texts,
                  remote: remoteEmail,
                })
              : null,
          formTree:
            mapping.resourceKind === "form"
              ? translatedFormTree({
                  sourceJson: sourceJson ?? {},
                  approved: texts,
                  source: sourceForm,
                  remote: remoteForm,
                })
              : null,
          blogPayload:
            mapping.resourceKind === "blog"
              ? translatedBlogPayload({
                  sourceFileContent,
                  sourceJson,
                  blogPostHtml: blogPostId ? blogPostHtml : null,
                  approved: texts,
                  remote: remoteBlog,
                })
              : null,
        });
        const hashOf = ({ emailPayload, formTree, blogPayload }: ReturnType<typeof translate>) =>
          hashHubspotContent(
            emailPayload?.content ??
              (formTree ? serializeHubspotDocument(formTree) : null) ??
              blogPayload?.content ??
              "",
          );
        const translated = translate(approved.prefilled);
        const { emailPayload, formTree, blogPayload } = translated;
        const contentHash = hashOf(translated);
        const action = decideHubspotPushLocaleAction({
          policy,
          remoteEmpty,
          remoteHash: remote ? hashOf(translate({})) : null,
          lastPushHash: pushHashes[locale],
          isOwnCopy: copyId != null && copyId === ownCopyId,
          isImportedCopy: importedHashes[locale] != null,
          contentHash,
        });
        if (action === "skip") {
          result.skippedLocales += 1;
          continue;
        }
        if (
          shouldSkipHubspotRemoteNewerCopy({
            hasCopy: !remoteEmpty,
            overwriteWhenRemoteNewer: hubspot.overwriteWhenRemoteNewer !== false,
            lastPushedAt: mapping.lastPushedAt,
            copyUpdatedAt: copyUpdatedAt(remote),
            pushedCopyUpdatedAt: copyId === ownCopyId ? copyUpdatedTimes[locale] : null,
          })
        ) {
          result.skippedLocales += 1;
          input.sync?.onSkipped("remote_newer", locale);
          pushWarning(
            `${label} [${locale}]: left as it is, because the copy was changed in HubSpot after the last push.`,
          );
          continue;
        }
        const rememberCreated = async (createdId: string) => {
          localeCopyIds[locale] = createdId;
          await rememberNewCopy(mapping.id, localeCopyIds);
          return createdId;
        };
        /** The text that the copy has after this push, to know it again at the next import. */
        let pushedTree: HubspotStringTree | null = null;
        let isComplete = true;

        if (mapping.resourceKind === "email" && emailPayload) {
          const live = remoteEmail ?? (await client.getEmail(mapping.sourceId));
          const applied = applyEmailDocument(live.widgets, emailPayload.tree);
          const styleSettings = emailPayload.styleSettings;
          const subject = applied.subject || live.subject;
          const targetId =
            copyId ??
            (await rememberCreated(
              (
                await client.cloneEmail({
                  id: mapping.sourceId,
                  cloneName: copyName,
                  language: hubspotCode,
                })
              ).id,
            ));
          await client.updateEmailDraft({
            id: targetId,
            name: copyName,
            language: hubspotCode,
            subject,
            widgets: applied.widgets,
            ...(styleSettings !== undefined ? { styleSettings } : {}),
          });
          copyId = targetId;
          pushedTree = buildEmailDocument({ subject, widgets: applied.widgets });
          const missing = countMissingEmailBlocks(live.widgets, emailPayload.tree);
          if (missing > 0) {
            isComplete = false;
            pushWarning(
              `${label} [${locale}]: the copy in HubSpot lacks ${missing} ${missing === 1 ? "block" : "blocks"} of the source email. Add what is missing there, or delete the copy, then push again.`,
            );
          }
        } else if (mapping.resourceKind === "form") {
          if (!sourceJson || !formTree) {
            throw new Error("hubspot_form_source_missing");
          }
          const live = remoteForm ?? (await client.getForm(mapping.sourceId));
          if (isNewEditorForm(live.definition) && !warnedNewEditorForms.has(mapping.sourceId)) {
            warnedNewEditorForms.add(mapping.sourceId);
            pushWarning(newEditorFormPushWarning(label));
          }
          const forms = {
            source: (sourceForm ?? live).definition,
            copy: live.definition,
            imported: readHubspotStringTree(sourceJson),
          };
          const written = formDefinitionForWrite(
            applyFormDocument(live.definition, withCopyGroupKeys(formTree, forms)),
            { name: copyName, language: hubspotCode, id: copyId ?? undefined },
          );
          if (copyId) {
            await client.replaceForm(copyId, written);
          } else {
            copyId = (await client.createForm(written)).id;
          }
          pushedTree = withSourceGroupKeys(buildFormDocument(written), {
            ...forms,
            copy: written,
          });
          const missing = remoteForm ? countMissingFormTexts(pushedTree, formTree) : 0;
          if (missing > 0) {
            isComplete = false;
            pushWarning(missingTextsWarning(`${label} [${locale}]`, missing));
          }
        } else if (blogPayload) {
          let missingPostTexts = 0;
          if (!copyId) {
            copyId = await rememberCreated(
              (
                await client.createBlogPostLanguageDraft({
                  id: mapping.sourceId,
                  language: hubspotCode,
                  name: copyName,
                })
              ).id,
            );
          }
          if (blogPostId && blogPostHtml) {
            const live = remoteBlog ?? (await client.getBlogPost(mapping.sourceId));
            const applied = blogDraftFieldsFromPostHtml({
              live,
              sourceHtml: blogPostHtml,
              remoteHtml: remoteBlog ? buildBlogPostHtmlDocument(remoteBlog, "") : null,
              prefilled: approved.prefilled,
            });
            const name = blogPostPushName({
              sourceName: mapping.sourceName,
              translatedName: applied.name,
              translatedHtmlTitle: applied.htmlTitle,
            });
            pushedTree = buildBlogContentDocument({ ...applied, name });
            missingPostTexts = countUnplacedBlogTexts(live, blogPayload.tree ?? {});
            await client.updateBlogDraft({
              id: copyId,
              name,
              htmlTitle: applied.htmlTitle,
              metaDescription: applied.metaDescription,
              featuredImageAltText: applied.featuredImageAltText,
              postBody: applied.postBody,
              postSummary: applied.postSummary,
              rssBody: applied.rssBody || undefined,
              rssSummary: applied.rssSummary,
              widgets: applied.widgets,
              layoutSections: applied.layoutSections,
              widgetContainers: applied.widgetContainers,
            });
          } else if (sourceJson && blogPayload.tree) {
            const live = remoteBlog ?? (await client.getBlogPost(mapping.sourceId));
            const applied = applyBlogContentDocument(live, blogPayload.tree);
            const name = blogPostPushName({
              sourceName: mapping.sourceName,
              translatedName: applied.name,
              translatedHtmlTitle: applied.htmlTitle,
            });
            pushedTree = buildBlogContentDocument({ ...applied, name });
            missingPostTexts = countUnplacedBlogTexts(live, blogPayload.tree ?? {});
            await client.updateBlogDraft({
              id: copyId,
              name,
              htmlTitle: applied.htmlTitle,
              metaDescription: applied.metaDescription,
              featuredImageAltText: applied.featuredImageAltText,
              postBody: applied.postBody,
              postSummary: applied.postSummary,
              rssBody: applied.rssBody || undefined,
              rssSummary: applied.rssSummary,
              widgets: applied.widgets,
              layoutSections: applied.layoutSections,
              widgetContainers: applied.widgetContainers,
            });
          } else {
            await client.updateBlogDraft({
              id: copyId,
              name: blogPostPushName({
                sourceName: mapping.sourceName,
                translatedHtmlTitle: blogPayload.htmlTitle,
              }),
              htmlTitle: blogPayload.htmlTitle ?? "",
              metaDescription: blogPayload.metaDescription ?? "",
              postBody: blogPayload.postBody ?? "",
            });
          }
          if (missingPostTexts > 0) {
            isComplete = false;
            pushWarning(missingTextsWarning(`${label} [${locale}]`, missingPostTexts));
          }
        }

        if (!copyId) {
          throw new Error("hubspot_locale_copy_missing");
        }
        localeCopyIds[locale] = copyId;
        // The push itself worked, so failing to read the time must not count as a failed push.
        const pushed = await readRemoteCopy(client, mapping.resourceKind, copyId).catch(() => null);
        const pushedAt = copyUpdatedAt(pushed);
        if (pushedAt) {
          copyUpdatedTimes[locale] = pushedAt;
        } else {
          delete copyUpdatedTimes[locale];
        }
        if (isComplete) {
          pushHashes[locale] = contentHash;
        } else {
          // The next push must write the rest, once the copy has room for it.
          delete pushHashes[locale];
        }
        if (pushedTree) {
          importedHashes[locale] = hubspotSeedHash(flattenHubspotDocument(pushedTree));
        }
        await rememberPush({
          id: mapping.id,
          localeCopyIds,
          lastPushContentHash: pushHashes,
          importedTranslationHashes: importedHashes,
          localeCopyUpdatedAt: copyUpdatedTimes,
        });
        result.pushedLocales += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "push_failed";
        if (isMissingBlogLanguageMessage(message)) {
          result.skippedLocales += 1;
          input.sync?.onSkipped("locale_unmapped", locale);
          pushWarning(`${label}: skipped ${locale} (${HUBSPOT_BLOG_LANGUAGE_HINT})`);
          continue;
        }
        logger.warn(
          { syncStateId: mapping.id, sourceId: mapping.sourceId, locale, error: String(error) },
          "hubspot push locale failed",
        );
        result.failedLocales += 1;
        pushWarning(`${label} [${locale}]: failed (${message})`);
        await markPushFailed(mapping.id, message);
      }
    }
  }

  return result;
}
