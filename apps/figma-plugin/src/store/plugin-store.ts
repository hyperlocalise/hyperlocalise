import { batch, computed, signal } from "@preact/signals";

import { shownLocaleByPage } from "../applied-page-locale";
import {
  fetchFigmaLocaleStatuses,
  canApplySelectedPages,
  selectedPagesCollected,
  type FigmaLocaleStatus,
} from "../figma-locale-status";
import { refreshFigmaOAuthSession } from "../figma-oauth";
import {
  HyperlocaliseClientError,
  resourceAuthFromSettings,
  type FigmaSession,
  type FigmaSessionProject,
} from "../hyperlocalise-client";
import { summarizeLanguageStatus } from "../language-status";
import { isLocalAppUrl } from "../local-development";
import { defaultSelectedLocale, localeLabel, translateToOptionsForProject } from "../locale-label";
import { projectLocalesMatch } from "../locale-map";
import type { FigmaPageJobBinding } from "../page-binding";
import { isTranslatingJobStatus, jobPollingStepProgress, pageJobFromCreate } from "../page-job-ui";
import { FIGMA_LOCALE_STATUS_PAGE_LIMIT } from "../page-selection";
import type {
  FigmaFileInfo,
  FigmaPageJob,
  FigmaPageOption,
  PluginSettings,
  PluralSelection,
} from "../plugin-messages";
import type { FigmaVariableCollectionSummary } from "../variables-model";
import { postPluginMessage, requestFromSandbox } from "../sandbox-request";
import {
  DEFAULT_APP_URL,
  DEFAULT_SETTINGS,
  resolvePersistedProjectId,
  selectedPagesShowSourceLocale,
} from "../settings";
import {
  formatActionError,
  type AppToast,
  type FigmaUploadPreview,
  type StepProgress,
} from "../workflow-ui";

export type BusyAction =
  | "login"
  | "bind"
  | "upload"
  | "apply"
  | "translate"
  | "design"
  | "variables"
  | "plural";

export type WorkflowTab = "translate" | "design" | "variables";

export const LEGACY_SESSION_MESSAGE =
  "Your previous Hyperlocalise sign-in is no longer supported. Connect with a connection token from Integrations.";

const SUCCESS_NOTICE_MS = 5_000;

const RECONNECT_ERROR_CODES = new Set([
  "unauthorized",
  "forbidden",
  "workspace_archived",
  "figma_api_key_not_found",
  "figma_access_token_invalid",
  "figma_connection_not_found",
]);

export function isReconnectError(error: unknown) {
  return error instanceof HyperlocaliseClientError && RECONNECT_ERROR_CODES.has(error.code);
}

export function clearConnection(current: PluginSettings): PluginSettings {
  return {
    ...current,
    accessToken: null,
    refreshToken: null,
    connectionToken: null,
    personalAccessToken: null,
    userEmail: null,
    organizationSlug: "",
    organizationName: null,
  };
}

/**
 * All plugin UI state as signals, plus the derived values and the small helpers every action
 * shares. One store per mounted App, so tests and plugin reopens start clean.
 */
export class PluginStore {
  // Connection and workspace
  readonly settings = signal<PluginSettings>(DEFAULT_SETTINGS);
  readonly tokenDraft = signal("");
  readonly projects = signal<FigmaSessionProject[]>([]);
  readonly booted = signal(false);
  readonly workspaceLoading = signal(false);
  readonly projectsReloading = signal(false);
  readonly pickingProject = signal(false);
  /** Set while the browser sign-in is open and the plugin waits for it to finish. */
  readonly signInUrl = signal<string | null>(null);

  // Figma file and pages
  readonly file = signal<FigmaFileInfo | null>(null);
  readonly pages = signal<FigmaPageOption[]>([]);
  readonly pagesLoading = signal(true);
  readonly pageBinding = signal<FigmaPageJobBinding | null>(null);
  readonly pageJob = signal<FigmaPageJob | null>(null);
  readonly jobPollPulse = signal(0);

  // Locales and workflow
  readonly localeStatuses = signal<FigmaLocaleStatus[]>([]);
  readonly localesLoading = signal(false);
  readonly applyStatusLoading = signal(false);
  readonly workflowTab = signal<WorkflowTab>("translate");
  readonly uploadPreview = signal<FigmaUploadPreview | null>(null);
  readonly uploadPreviewLoading = signal(false);
  readonly applyProgress = signal<StepProgress | null>(null);
  /** Layers that no longer fit after the last Apply, per language. */
  readonly fitIssues = signal<Array<{ locale: string; nodeIds: string[] }>>([]);
  readonly translateProgress = signal<StepProgress | null>(null);
  /** The text layer whose plural forms are being edited; null when the editor is closed. */
  readonly pluralSelection = signal<PluralSelection | null>(null);
  readonly pluralEditorOpen = signal(false);

  // Variables
  readonly variableCollections = signal<FigmaVariableCollectionSummary[]>([]);
  readonly variablesLoading = signal(false);
  readonly selectedCollectionIds = signal<string[]>([]);

  // Feedback
  readonly busy = signal<BusyAction | null>(null);
  readonly toast = signal<AppToast | null>(null);
  readonly statusMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  /** The page an in-flight action belongs to; results for other pages are dropped. */
  readonly pageRef: { current: string | null } = { current: null };
  signInAbort: AbortController | null = null;
  hasReceivedReady = false;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshInFlight: Promise<boolean> | null = null;

  // Derived values
  readonly selectedPageIds = computed(() => this.settings.value.selectedPageIds);
  readonly auth = computed(() => resourceAuthFromSettings(this.settings.value));
  readonly connected = computed(() => Boolean(this.auth.value));
  readonly allowConnectionToken = computed(() => isLocalAppUrl(this.settings.value.appUrl));
  readonly selectedProject = computed(() =>
    this.projects.value.find((project) => project.id === this.settings.value.projectId),
  );
  readonly sourceLocale = computed(() => this.selectedProject.value?.sourceLocale ?? "en");
  readonly translateToOptions = computed(() =>
    translateToOptionsForProject(this.selectedProject.value),
  );

  readonly showConnectScreen = computed(() => this.booted.value && !this.connected.value);
  readonly showProjectScreen = computed(
    () =>
      this.booted.value &&
      this.connected.value &&
      (this.pickingProject.value || !this.settings.value.projectId),
  );
  readonly showWorkflowScreen = computed(
    () =>
      this.booted.value &&
      this.connected.value &&
      Boolean(this.settings.value.projectId) &&
      !this.pickingProject.value,
  );
  readonly showUploadScreen = computed(
    () => this.showWorkflowScreen.value && Boolean(this.uploadPreview.value),
  );
  readonly workflowHydrating = computed(
    () =>
      this.workspaceLoading.value ||
      (this.pagesLoading.value &&
        this.pages.value.length === 0 &&
        Boolean(this.settings.value.projectId)),
  );

  readonly sourceLocaleStatus = computed(
    () =>
      this.localeStatuses.value.find((entry) => entry.isSource) ??
      this.localeStatuses.value.find((entry) => entry.locale === this.sourceLocale.value),
  );
  readonly shownLocaleByPage = computed(() =>
    shownLocaleByPage(
      this.pages.value,
      this.settings.value.appliedLocaleByPage,
      this.settings.value.projectId,
    ),
  );
  readonly canUploadSource = computed(() =>
    selectedPagesShowSourceLocale(
      this.shownLocaleByPage.value,
      this.selectedPageIds.value,
      this.sourceLocale.value,
    ),
  );
  readonly pagesUploaded = computed(() =>
    selectedPagesCollected(this.sourceLocaleStatus.value, this.selectedPageIds.value),
  );

  private readonly readyForPageWork = computed(
    () =>
      this.connected.value &&
      Boolean(this.settings.value.projectId) &&
      this.selectedPageIds.value.length > 0,
  );

  readonly canUpload = computed(
    () =>
      this.readyForPageWork.value &&
      this.canUploadSource.value &&
      this.busy.value == null &&
      Boolean(this.file.value) &&
      !this.pagesLoading.value,
  );
  statusForLocale(locale: string) {
    return this.localeStatuses.value.find((entry) => projectLocalesMatch(locale, entry.locale));
  }

  /** Languages the next Apply writes: several onto copies, otherwise the one selected. */
  readonly chosenApplyLocales = computed(() => {
    const settings = this.settings.value;
    if (settings.applyTarget === "copies") {
      const targets = this.translateToOptions.value
        .map((option) => option.value)
        .filter((locale) => !projectLocalesMatch(locale, this.sourceLocale.value));
      const chosen = settings.applyLocales.filter((locale) => targets.includes(locale));
      if (chosen.length > 0) {
        return chosen;
      }
    }
    return settings.selectedLocale ? [settings.selectedLocale] : [];
  });
  readonly notReadyApplyLocales = computed(() =>
    this.chosenApplyLocales.value.filter(
      (locale) => !canApplySelectedPages(this.statusForLocale(locale), this.selectedPageIds.value),
    ),
  );
  readonly applyButtonDisabled = computed(() => {
    const busy = this.busy.value;
    const eligible =
      this.readyForPageWork.value &&
      this.chosenApplyLocales.value.length > 0 &&
      this.notReadyApplyLocales.value.length === 0;
    return (
      (!eligible && busy !== "apply") ||
      this.applyStatusLoading.value ||
      (busy != null && busy !== "apply")
    );
  });
  readonly applyLabel = computed(() => {
    const locales = this.chosenApplyLocales.value;
    if (locales.length > 1) {
      return `Apply ${locales.length} languages`;
    }
    const [only] = locales;
    if (!only) {
      return "Apply";
    }
    return projectLocalesMatch(only, this.sourceLocale.value)
      ? "Restore original"
      : `Apply ${localeLabel(only)}`;
  });

  /** One row per language for the selected pages; the original first. */
  readonly languageRows = computed(() => {
    const settings = this.settings.value;
    const pageIds = this.selectedPageIds.value;
    const sourceLocale = this.sourceLocale.value;
    const chosen = this.chosenApplyLocales.value;
    const shown = new Set(
      pageIds.map((pageId) => this.shownLocaleByPage.value[pageId] || sourceLocale),
    );
    const onCanvas = shown.size === 1 ? [...shown][0] : null;
    return this.translateToOptions.value.map((option) => {
      const isSource = projectLocalesMatch(option.value, sourceLocale);
      return {
        locale: option.value,
        label: option.label,
        isSource,
        summary: summarizeLanguageStatus(
          isSource ? this.sourceLocaleStatus.value : this.statusForLocale(option.value),
          pageIds,
          isSource,
        ),
        chosen: chosen.some((locale) => projectLocalesMatch(locale, option.value)),
        onCanvas: onCanvas != null && projectLocalesMatch(onCanvas, option.value),
      };
    });
  });
  readonly canTranslate = computed(() => {
    const { selectedLocale } = this.settings.value;
    return (
      this.readyForPageWork.value &&
      Boolean(selectedLocale) &&
      selectedLocale !== this.sourceLocale.value &&
      !this.localesLoading.value &&
      (this.pagesUploaded.value || this.canUploadSource.value) &&
      this.busy.value == null &&
      Boolean(this.file.value) &&
      !this.pagesLoading.value
    );
  });

  readonly sourceNotShownMessage = computed(
    () =>
      `These pages show another language. Choose ${localeLabel(this.sourceLocale.value)} and apply it first.`,
  );

  readonly uploadTooltip = computed(() => {
    if (this.canUpload.value) {
      return undefined;
    }
    if (this.selectedPageIds.value.length === 0) {
      return "Select a page to upload.";
    }
    if (!this.canUploadSource.value) {
      return this.sourceNotShownMessage.value;
    }
    if (this.pagesLoading.value) {
      return "Loading pages…";
    }
    return this.busy.value != null ? "Wait for the current step to finish." : undefined;
  });
  readonly translateTooltip = computed(() => {
    if (this.canTranslate.value) {
      return undefined;
    }
    if (this.settings.value.selectedLocale === this.sourceLocale.value) {
      return "Choose a language to translate into.";
    }
    if (this.selectedPageIds.value.length === 0) {
      return "Select a page to translate.";
    }
    if (this.localesLoading.value) {
      return "Loading translation status…";
    }
    if (!this.pagesUploaded.value && !this.canUploadSource.value) {
      return this.sourceNotShownMessage.value;
    }
    return this.busy.value != null ? "Wait for the current step to finish." : undefined;
  });
  readonly applyTooltip = computed(() => {
    if (!this.applyButtonDisabled.value) {
      return this.settings.value.applyTarget === "copies"
        ? "Write translations to a copy of each page"
        : "Write translations to the selected pages";
    }
    const busy = this.busy.value;
    if (this.chosenApplyLocales.value.length === 0) {
      return "Choose a language.";
    }
    if (this.selectedPageIds.value.length === 0) {
      return "Select a page to apply.";
    }
    if (this.applyStatusLoading.value) {
      return "Loading translation status…";
    }
    if (busy != null && busy !== "apply") {
      return "Wait for the current step to finish.";
    }
    const notReady = this.notReadyApplyLocales.value.map((locale) => localeLabel(locale));
    if (notReady.length === 1) {
      return `${notReady[0]} isn't ready on the selected pages yet.`;
    }
    if (notReady.length > 1) {
      return `${notReady.length} chosen languages aren't ready on the selected pages yet.`;
    }
    return "No translations for the selected pages yet.";
  });

  readonly pageJobPollingProgress = computed(() => {
    const job = this.pageJob.value;
    return job &&
      this.selectedPageIds.value.length === 1 &&
      this.busy.value == null &&
      isTranslatingJobStatus(job.status)
      ? jobPollingStepProgress(job.status, this.jobPollPulse.value)
      : null;
  });
  readonly allPagesSelected = computed(() => {
    const selectable = Math.min(this.pages.value.length, FIGMA_LOCALE_STATUS_PAGE_LIMIT);
    return selectable > 0 && this.selectedPageIds.value.length === selectable;
  });

  // Shared helpers

  /** Copies take several languages at once; originals show one language at a time. */
  chooseLocale(locale: string) {
    const settings = this.settings.value;
    if (settings.applyTarget !== "copies" || projectLocalesMatch(locale, this.sourceLocale.value)) {
      this.updateSettings({ selectedLocale: locale, applyLocales: [] });
      return;
    }
    const current = this.chosenApplyLocales.value.filter(
      (entry) => !projectLocalesMatch(entry, this.sourceLocale.value),
    );
    const next = current.includes(locale)
      ? current.filter((entry) => entry !== locale)
      : [...current, locale];
    this.updateSettings({
      applyLocales: next,
      selectedLocale: next.includes(settings.selectedLocale)
        ? settings.selectedLocale
        : (next[0] ?? locale),
    });
  }

  persistSettings(next: PluginSettings) {
    const settingsToStore = { ...next, appUrl: DEFAULT_APP_URL };
    this.settings.value = settingsToStore;
    postPluginMessage({ type: "storage-set", settings: settingsToStore });
  }

  updateSettings(patch: Partial<PluginSettings>) {
    this.persistSettings({ ...this.settings.value, ...patch });
  }

  /** Success and info notices fade; warnings and errors stay until dismissed or the next action. */
  showToast(message: string, tone: AppToast["tone"] = "positive") {
    this.toast.value = { message, tone };
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (tone === "positive" || tone === "info") {
      this.toastTimer = setTimeout(() => {
        this.toast.value = null;
        this.toastTimer = null;
      }, SUCCESS_NOTICE_MS);
    }
  }

  dismissToast() {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toast.value = null;
  }

  dispose() {
    this.dismissToast();
    this.signInAbort?.abort();
  }

  openExternal(url: string) {
    postPluginMessage({ type: "open-external", url });
  }

  applyLoadedSession(session: FigmaSession, current: PluginSettings) {
    this.projects.value = session.projects;
    const projectId = resolvePersistedProjectId(current.projectId, session.projects);
    const project = session.projects.find((entry) => entry.id === projectId);
    this.persistSettings({
      ...current,
      userEmail: null,
      organizationSlug: session.organization.slug ?? "",
      organizationName: session.organization.name,
      projectId,
      selectedLocale: defaultSelectedLocale(project ?? null, current.selectedLocale),
    });
  }

  /**
   * Swaps an expired access token for a new one. Concurrent callers share one request, so
   * several background loads failing at once refresh the session only once.
   */
  refreshSession(): Promise<boolean> {
    if (!this.refreshInFlight) {
      const settings = this.settings.value;
      this.refreshInFlight = refreshFigmaOAuthSession({
        appUrl: settings.appUrl,
        refreshToken: settings.refreshToken,
      })
        .then((tokens) => {
          if (!tokens) {
            return false;
          }
          // New tokens re-run the loaders that depend on them.
          this.updateSettings({
            accessToken: tokens.access_token,
            refreshToken: tokens.refresh_token,
            connectionToken: null,
          });
          return true;
        })
        .catch(() => false)
        .finally(() => {
          this.refreshInFlight = null;
        });
    }
    return this.refreshInFlight;
  }

  /** The connection can no longer be used: back to Connect with a plain explanation. */
  endSession(error: unknown) {
    batch(() => {
      this.persistSettings(clearConnection(this.settings.value));
      this.errorMessage.value = null;
    });
    this.showToast(formatActionError(error), "warn");
  }

  private async recoverSession(error: unknown): Promise<"refreshed" | "ended" | "unhandled"> {
    if (
      error instanceof HyperlocaliseClientError &&
      error.code === "figma_access_token_invalid" &&
      (await this.refreshSession())
    ) {
      return "refreshed";
    }
    if (isReconnectError(error)) {
      this.endSession(error);
      return "ended";
    }
    return "unhandled";
  }

  /** For button actions: tell the user what happened, in plain words. */
  async handleActionError(error: unknown, fallbackTone: AppToast["tone"] = "critical") {
    const outcome = await this.recoverSession(error);
    if (outcome === "refreshed") {
      this.showToast("Your session was renewed. Try that again.", "info");
      return;
    }
    if (outcome === "unhandled") {
      this.showToast(formatActionError(error), fallbackTone);
    }
  }

  /** For loads nobody clicked: renew silently, and only show errors a person can act on. */
  async reportBackgroundError(error: unknown, fallback: string) {
    if ((await this.recoverSession(error)) !== "unhandled") {
      return;
    }
    this.errorMessage.value =
      error instanceof HyperlocaliseClientError ? formatActionError(error) : fallback;
  }

  async runAction(action: BusyAction, work: () => Promise<void>) {
    batch(() => {
      this.busy.value = action;
      this.errorMessage.value = null;
      this.dismissToast();
    });
    try {
      await work();
    } catch (error) {
      await this.handleActionError(error);
    } finally {
      this.busy.value = null;
    }
  }

  loadPageBinding(pageId: string) {
    void requestFromSandbox({ type: "binding-read", pageId }, "binding-loaded")
      .then((loaded) => {
        if (loaded.pageId === pageId) {
          this.pageBinding.value = loaded.binding;
        }
      })
      .catch(() => {
        this.pageBinding.value = null;
      });
  }

  updatePageSelection(nextIds: string[]) {
    batch(() => {
      this.updateSettings({ selectedPageIds: nextIds.slice(0, FIGMA_LOCALE_STATUS_PAGE_LIMIT) });
      this.pageJob.value = null;
      this.statusMessage.value = null;
      this.errorMessage.value = null;
    });
    this.pageRef.current = nextIds[0] ?? null;
    if (nextIds.length === 1 && nextIds[0]) {
      this.loadPageBinding(nextIds[0]);
    } else {
      this.pageBinding.value = null;
    }
  }

  persistBinding(binding: FigmaPageJobBinding | null, pageId: string) {
    if (this.pageRef.current === pageId) {
      this.pageBinding.value = binding;
    }
    if (binding) {
      postPluginMessage({ type: "binding-set", binding, pageId });
    } else {
      postPluginMessage({ type: "binding-clear", pageId });
    }
  }

  /** Stores the last job id without resetting appUrl (mirrors the sandbox copy). */
  private rememberLastJobId(jobId: string) {
    const next = { ...this.settings.value, lastJobId: jobId };
    this.settings.value = next;
    postPluginMessage({ type: "storage-set", settings: next });
  }

  rememberPageJob(job: FigmaPageJob, pageId: string) {
    this.persistBinding(
      { projectId: job.projectId, jobId: job.jobId, sourcePath: job.sourcePath },
      pageId,
    );
    if (this.pageRef.current !== pageId) {
      return;
    }
    this.pageJob.value = job;
    this.rememberLastJobId(job.jobId);
  }

  rememberCreatedJob(
    created: { jobId: string; projectId: string; sourcePath: string },
    pageId: string,
    options: { showInFlightUi: boolean; targetLocales: string[] },
  ) {
    this.persistBinding(
      { projectId: created.projectId, jobId: created.jobId, sourcePath: created.sourcePath },
      pageId,
    );
    if (this.pageRef.current === pageId) {
      this.pageJob.value = options.showInFlightUi
        ? pageJobFromCreate({ ...created, targetLocales: options.targetLocales })
        : null;
    }
    this.rememberLastJobId(created.jobId);
  }

  async refreshLocaleStatuses(options?: {
    projectId?: string;
    project?: FigmaSessionProject | null;
  }) {
    const settings = this.settings.value;
    const auth = this.auth.value;
    const file = this.file.value;
    const pageIds = this.selectedPageIds.value;
    const projectId = options?.projectId?.trim() || settings.projectId.trim();
    if (!auth || !file || !projectId || pageIds.length === 0) {
      this.localeStatuses.value = [];
      return;
    }
    const project =
      options?.project ??
      this.projects.value.find((entry) => entry.id === projectId) ??
      this.selectedProject.value;
    this.localeStatuses.value = await fetchFigmaLocaleStatuses({
      appUrl: settings.appUrl,
      auth,
      projectId,
      fileKey: file.fileKey,
      pageIds,
      sourceLocale: project?.sourceLocale?.trim() || this.sourceLocale.value,
      targetLocales: project?.targetLocales ?? [],
    });
  }
}
