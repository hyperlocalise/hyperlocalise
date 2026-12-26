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
import type { FileProgress } from "@/components/ui/file-progress";
import { makeAutoObservable } from "mobx";
import { MEMORY_IMPORT_EXTENSIONS } from "@/lib/memory/interchange-formats";
import { isDifferentLanguage } from "@/lib/projects/files/bilingual-file-inspection";
import { fileKey, MAX_PICKED_FILES } from "@/packages/files/uploading-files/picked-files";
import type { SyncProvider } from "@/packages/projects/syncing-content/content-sync";

import type { OrganizationMembershipRole } from "@/lib/database/types";

/*
 * State for the steps after a workspace is created: create a project, add content to
 * it, bring a glossary and translation memory, invite people, then a summary. The workspace step itself is a
 * form on its own page (`/auth/onboarding`), so it only counts toward the progress here.
 */

export type WorkspaceSetupStep = "project" | "content" | "knowledge" | "team" | "done";

export type WorkspaceSetupOptions = {
  /** The person may create glossaries and memories; without it the step is left out. */
  canImportKnowledge: boolean;
  /** The person may invite members; without it the step is left out. */
  canInvite: boolean;
};

export type CreatedSetupProject = {
  id: string;
  name: string;
  sourceLocale: string;
  targetLocales: string[];
};

export type ProjectDraftError = "name_required" | "target_locales_required";

/** What a source file says about itself, read before it is uploaded. */
export type SourceFileDetails = {
  /** Null when the file doesn't name its language. */
  sourceLocale: string | null;
  /** The file also carries translations, which setup doesn't bring in. */
  hasTranslations: boolean;
};

export type SourceFileStatus = "checking" | "ready" | "uploading" | "uploaded" | "failed";

export type SourceFileUpload = {
  /** Tells it from the other picked files. */
  key: string;
  file: File;
  status: SourceFileStatus;
  /** How far its upload is, from when it starts. */
  progress?: FileProgress;
  /** The language the file is in, when that isn't the project's source language. */
  wrongLocale: string | null;
  hasTranslations: boolean;
  /** Why the last upload failed, as the person should read it. */
  error: string | null;
};

/** A sync added to the project during setup. How it is doing comes from the server. */
export type SetupSync = {
  id: string;
  provider: SyncProvider;
  /** The repository, or the name of the connection. */
  name: string;
  /** Why the first run didn't start, as the person should read it. The sync itself is saved. */
  startError: string | null;
};

export type KnowledgeKind = "glossary" | "memory";
/**
 * `imported` means go-svc accepted the file and queued it: glossary and memory imports finish
 * on the import workers, so a file can still fail after setup moves on. Setup says the import
 * started, never that it finished.
 */
export type KnowledgeImportStatus = "idle" | "importing" | "imported" | "failed";
export type KnowledgeFileError = "unsupported_format" | "file_too_large";

export type KnowledgeImport = {
  file: File | null;
  status: KnowledgeImportStatus;
  /** How far its upload is, from when it starts. */
  progress?: FileProgress;
  /** Why the last import failed, as the person should read it. */
  error: string | null;
};

export type InviteDraftError = "email_invalid" | "email_duplicate";
export type SetupInviteStatus = "queued" | "sending" | "sent" | "failed";

export type SetupInvite = {
  email: string;
  role: OrganizationMembershipRole;
  status: SetupInviteStatus;
  error: string | null;
};

/** The workspace step, already done when this store exists, counts as step 1. */
const WORKSPACE_STEP_COUNT = 1;

export const DEFAULT_SETUP_SOURCE_LOCALE = "en-US";
export const DEFAULT_SETUP_INVITE_ROLE: OrganizationMembershipRole = "translator";

/** Roles offered when inviting, most common first. */
export const SETUP_INVITE_ROLES: readonly OrganizationMembershipRole[] = [
  "translator",
  "reviewer",
  "developer",
  "localization_manager",
  "admin",
  "member",
];

export const GLOSSARY_IMPORT_EXTENSIONS = ["csv", "tbx", "xlsx"] as const;
export const KNOWLEDGE_IMPORT_MAX_BYTES = 100 * 1024 * 1024;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function fileExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1).toLowerCase();
}

/** A readable name for a glossary or memory made from an uploaded file. */
export function knowledgeNameFromFilename(filename: string): string {
  const dot = filename.lastIndexOf(".");
  const base = (dot > 0 ? filename.slice(0, dot) : filename).trim();
  return base || filename;
}

export function validateKnowledgeFile(kind: KnowledgeKind, file: File): KnowledgeFileError | null {
  const allowed: readonly string[] =
    kind === "glossary" ? GLOSSARY_IMPORT_EXTENSIONS : MEMORY_IMPORT_EXTENSIONS;
  if (!allowed.includes(fileExtension(file.name))) {
    return "unsupported_format";
  }
  if (file.size > KNOWLEDGE_IMPORT_MAX_BYTES) {
    return "file_too_large";
  }
  return null;
}

function emptyImport(): KnowledgeImport {
  return { file: null, status: "idle", error: null };
}

export class WorkspaceSetupStore {
  readonly organizationSlug: string;
  readonly options: WorkspaceSetupOptions;

  step: WorkspaceSetupStep = "project";

  projectName = "";
  sourceLocale = DEFAULT_SETUP_SOURCE_LOCALE;
  targetLocales: string[] = [];
  projectErrors: Partial<Record<"name" | "targetLocales", ProjectDraftError>> = {};
  isCreatingProject = false;
  projectRequestError: string | null = null;
  project: CreatedSetupProject | null = null;

  sourceFiles: SourceFileUpload[] = [];
  syncs: SetupSync[] = [];

  glossary: KnowledgeImport = emptyImport();
  memory: KnowledgeImport = emptyImport();
  knowledgeFileErrors: Partial<Record<KnowledgeKind, KnowledgeFileError>> = {};

  inviteEmail = "";
  inviteRole: OrganizationMembershipRole = DEFAULT_SETUP_INVITE_ROLE;
  inviteDraftError: InviteDraftError | null = null;
  invites: SetupInvite[] = [];

  constructor(organizationSlug: string, options: WorkspaceSetupOptions) {
    this.organizationSlug = organizationSlug;
    this.options = options;
    makeAutoObservable(this, { organizationSlug: false, options: false }, { autoBind: true });
  }

  /** The steps this person goes through, in order, without the summary. */
  get steps(): WorkspaceSetupStep[] {
    const steps: WorkspaceSetupStep[] = ["project", "content"];
    if (this.options.canImportKnowledge) {
      steps.push("knowledge");
    }
    if (this.options.canInvite) {
      steps.push("team");
    }
    return steps;
  }

  get totalSteps() {
    return WORKSPACE_STEP_COUNT + this.steps.length;
  }

  /** 1-based, counting the workspace step; the summary shows as the last step done. */
  get currentStepNumber() {
    if (this.step === "done") {
      return this.totalSteps;
    }
    return WORKSPACE_STEP_COUNT + this.steps.indexOf(this.step) + 1;
  }

  get isOptionalStep() {
    return this.step === "content" || this.step === "knowledge" || this.step === "team";
  }

  get canGoBack() {
    return this.step === "team" && this.steps.includes("knowledge");
  }

  /** Files still to upload: new ones and ones that failed last time. */
  get filesToUpload() {
    return this.sourceFiles.filter(
      ({ status, wrongLocale }) => (status === "ready" || status === "failed") && !wrongLocale,
    );
  }

  get isCheckingFiles() {
    return this.sourceFiles.some(({ status }) => status === "checking");
  }

  get isUploadingFiles() {
    return this.sourceFiles.some(({ status }) => status === "uploading");
  }

  /** Every picked file is in the project; one in another language has to be removed first. */
  get areFilesUploaded() {
    return this.sourceFiles.every(({ status }) => status === "uploaded");
  }

  get uploadedFileCount() {
    return this.sourceFiles.filter(({ status }) => status === "uploaded").length;
  }

  /** How many more files can be picked. */
  get freeFileSlots() {
    return MAX_PICKED_FILES - this.sourceFiles.length;
  }

  get hasContent() {
    return this.uploadedFileCount > 0 || this.syncs.length > 0;
  }

  get hasKnowledgeFiles() {
    return Boolean(this.glossary.file || this.memory.file);
  }

  get isImportingKnowledge() {
    return this.glossary.status === "importing" || this.memory.status === "importing";
  }

  get isSendingInvites() {
    return this.invites.some((invite) => invite.status === "sending");
  }

  get sentInviteCount() {
    return this.invites.filter((invite) => invite.status === "sent").length;
  }

  /** Invites still to send: new ones and ones that failed last time. */
  get unsentInvites() {
    return this.invites.filter(
      (invite) => invite.status === "queued" || invite.status === "failed",
    );
  }

  knowledgeImport(kind: KnowledgeKind): KnowledgeImport {
    return kind === "glossary" ? this.glossary : this.memory;
  }

  // Project

  setProjectName(name: string) {
    this.projectName = name;
    if (name.trim()) {
      delete this.projectErrors.name;
    }
  }

  setSourceLocale(locale: string) {
    this.sourceLocale = locale;
    this.targetLocales = this.targetLocales.filter((target) => target !== locale);
  }

  setTargetLocales(locales: string[]) {
    this.targetLocales = locales.filter((locale) => locale !== this.sourceLocale);
    if (this.targetLocales.length > 0) {
      delete this.projectErrors.targetLocales;
    }
  }

  addTargetLocale(locale: string) {
    if (locale === this.sourceLocale || this.targetLocales.includes(locale)) {
      return;
    }
    this.setTargetLocales([...this.targetLocales, locale]);
  }

  /** Checks the draft and marks the request as started; false when it can't start. */
  beginCreateProject(): boolean {
    if (this.isCreatingProject || this.project) {
      return false;
    }
    const errors: typeof this.projectErrors = {};
    if (!this.projectName.trim()) {
      errors.name = "name_required";
    }
    if (this.targetLocales.length === 0) {
      errors.targetLocales = "target_locales_required";
    }
    this.projectErrors = errors;
    if (Object.keys(errors).length > 0) {
      return false;
    }
    this.isCreatingProject = true;
    this.projectRequestError = null;
    return true;
  }

  completeCreateProject(project: CreatedSetupProject) {
    this.isCreatingProject = false;
    this.project = project;
    this.advanceFrom("project");
  }

  failCreateProject(message: string) {
    this.isCreatingProject = false;
    this.projectRequestError = message;
  }

  // Content

  /** Adds files that aren't picked yet, and returns the ones to check. */
  addSourceFiles(files: File[]): File[] {
    if (this.isUploadingFiles) {
      return [];
    }
    const picked = new Set(this.sourceFiles.map(({ key }) => key));
    const added: File[] = [];
    for (const file of files) {
      const key = fileKey(file);
      if (picked.has(key) || this.freeFileSlots <= 0) {
        continue;
      }
      picked.add(key);
      added.push(file);
      this.sourceFiles.push({
        key,
        file,
        status: "checking",
        wrongLocale: null,
        hasTranslations: false,
        error: null,
      });
    }
    return added;
  }

  completeSourceFileCheck(key: string, { sourceLocale, hasTranslations }: SourceFileDetails) {
    const entry = this.sourceFile(key);
    if (entry?.status !== "checking") {
      return;
    }
    entry.status = "ready";
    entry.hasTranslations = hasTranslations;
    entry.wrongLocale =
      sourceLocale && isDifferentLanguage(sourceLocale, this.project?.sourceLocale)
        ? sourceLocale
        : null;
  }

  /** Takes a file off the list; one that is in the project, or on its way, stays. */
  removeSourceFile(key: string) {
    this.sourceFiles = this.sourceFiles.filter(
      (entry) => entry.key !== key || entry.status === "uploading" || entry.status === "uploaded",
    );
  }

  /** The files to upload now, each marked as uploading. */
  beginSourceFileUploads(): { key: string; file: File }[] {
    if (this.isUploadingFiles || this.isCheckingFiles) {
      return [];
    }
    const batch = this.filesToUpload;
    for (const entry of batch) {
      entry.status = "uploading";
      entry.progress = { state: "waiting" };
      entry.error = null;
    }
    return batch.map(({ key, file }) => ({ key, file }));
  }

  showSourceFileSent(key: string, progress: FileProgress) {
    const entry = this.sourceFile(key);
    if (entry?.status === "uploading") {
      entry.progress = progress;
    }
  }

  completeSourceFileUpload(key: string) {
    const entry = this.sourceFile(key);
    if (entry) {
      entry.status = "uploaded";
      entry.progress = { state: "done" };
    }
  }

  failSourceFileUpload(key: string, message: string) {
    const entry = this.sourceFile(key);
    if (entry) {
      entry.status = "failed";
      entry.progress = { state: "failed" };
      entry.error = message;
    }
  }

  addSync(sync: Omit<SetupSync, "startError">) {
    this.syncs.push({ ...sync, startError: null });
  }

  /** Null once the run started. */
  setSyncStartError(id: string, message: string | null) {
    const sync = this.syncs.find((entry) => entry.id === id);
    if (sync) {
      sync.startError = message;
    }
  }

  /** Moves on once every picked file is in the project. A sync goes on without the page. */
  finishContentStep() {
    if (this.step === "content" && this.areFilesUploaded) {
      this.advanceFrom("content");
    }
  }

  skipContent() {
    if (this.step === "content" && !this.isUploadingFiles) {
      this.advanceFrom("content");
    }
  }

  // Glossary and memory

  /** Picks a file, or clears it with null; a file already imported can't be swapped. */
  setKnowledgeFile(kind: KnowledgeKind, file: File | null) {
    const current = this.knowledgeImport(kind);
    if (current.status === "importing" || current.status === "imported") {
      return;
    }
    const fileError = file ? validateKnowledgeFile(kind, file) : null;
    if (fileError) {
      this.knowledgeFileErrors[kind] = fileError;
      return;
    }
    delete this.knowledgeFileErrors[kind];
    this.replaceImport(kind, { file, status: "idle", error: null });
  }

  /** The imports to run now, each marked as importing. */
  beginKnowledgeImports(): KnowledgeKind[] {
    if (this.isImportingKnowledge) {
      return [];
    }
    const kinds = (["glossary", "memory"] as const).filter((kind) => {
      const entry = this.knowledgeImport(kind);
      return entry.file && (entry.status === "idle" || entry.status === "failed");
    });
    for (const kind of kinds) {
      this.replaceImport(kind, {
        ...this.knowledgeImport(kind),
        status: "importing",
        progress: { state: "sending", sent: 0 },
        error: null,
      });
    }
    return kinds;
  }

  showKnowledgeSent(kind: KnowledgeKind, progress: FileProgress) {
    const entry = this.knowledgeImport(kind);
    if (entry.status === "importing") {
      entry.progress = progress;
    }
  }

  completeKnowledgeImport(kind: KnowledgeKind) {
    this.replaceImport(kind, {
      ...this.knowledgeImport(kind),
      status: "imported",
      progress: { state: "done" },
      error: null,
    });
  }

  failKnowledgeImport(kind: KnowledgeKind, message: string) {
    this.replaceImport(kind, {
      ...this.knowledgeImport(kind),
      status: "failed",
      progress: { state: "failed" },
      error: message,
    });
  }

  /** Moves on once nothing is importing and nothing failed. */
  finishKnowledgeStep() {
    if (this.step !== "knowledge" || this.isImportingKnowledge) {
      return;
    }
    const failed = this.glossary.status === "failed" || this.memory.status === "failed";
    if (!failed) {
      this.advanceFrom("knowledge");
    }
  }

  skipKnowledge() {
    if (this.step === "knowledge" && !this.isImportingKnowledge) {
      this.advanceFrom("knowledge");
    }
  }

  // Invites

  setInviteEmail(email: string) {
    this.inviteEmail = email;
    this.inviteDraftError = null;
  }

  setInviteRole(role: OrganizationMembershipRole) {
    this.inviteRole = role;
  }

  /** Adds the drafted email to the list; false when it isn't a new, valid address. */
  addInvite(): boolean {
    const email = this.inviteEmail.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email)) {
      this.inviteDraftError = "email_invalid";
      return false;
    }
    if (this.invites.some((invite) => invite.email === email)) {
      this.inviteDraftError = "email_duplicate";
      return false;
    }
    this.invites.push({ email, role: this.inviteRole, status: "queued", error: null });
    this.inviteEmail = "";
    this.inviteDraftError = null;
    return true;
  }

  /** Takes an invite off the list before it is sent. */
  removeInvite(email: string) {
    this.invites = this.invites.filter(
      (invite) => invite.email !== email || invite.status === "sent" || invite.status === "sending",
    );
  }

  /** The emails to send now, each marked as sending. */
  beginSendingInvites(): SetupInvite[] {
    if (this.isSendingInvites) {
      return [];
    }
    const batch = this.unsentInvites;
    for (const invite of batch) {
      invite.status = "sending";
      invite.error = null;
    }
    return batch.map((invite) => ({ ...invite }));
  }

  markInviteSent(email: string) {
    const invite = this.invites.find((entry) => entry.email === email);
    if (invite) {
      invite.status = "sent";
      invite.error = null;
    }
  }

  markInviteFailed(email: string, message: string) {
    const invite = this.invites.find((entry) => entry.email === email);
    if (invite) {
      invite.status = "failed";
      invite.error = message;
    }
  }

  /** Moves on once every invite went out. */
  finishTeamStep() {
    if (this.step !== "team" || this.isSendingInvites) {
      return;
    }
    if (this.invites.every((invite) => invite.status === "sent")) {
      this.advanceFrom("team");
    }
  }

  skipInvites() {
    if (this.step === "team" && !this.isSendingInvites) {
      this.advanceFrom("team");
    }
  }

  back() {
    if (this.canGoBack) {
      this.step = "knowledge";
    }
  }

  private sourceFile(key: string) {
    return this.sourceFiles.find((entry) => entry.key === key);
  }

  private advanceFrom(step: WorkspaceSetupStep) {
    const steps = this.steps;
    const next = steps[steps.indexOf(step) + 1];
    this.step = next ?? "done";
  }

  private replaceImport(kind: KnowledgeKind, value: KnowledgeImport) {
    if (kind === "glossary") {
      this.glossary = value;
    } else {
      this.memory = value;
    }
  }
}
