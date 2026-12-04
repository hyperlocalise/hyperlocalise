import { batch } from "@preact/signals";
import { useEffect } from "preact/hooks";

import {
  fetchCurrentFigmaJob,
  FIGMA_JOB_POLL_INTERVAL_MS,
  getFigmaJob,
  resourceAuthFromSettings,
} from "../hyperlocalise-client";
import { isInFlightJobStatus, isTranslatingJobStatus } from "../page-job-ui";
import { normalizeSelectedPageIds, resolveSelectedPageIds } from "../page-selection";
import type { SandboxToUiMessage } from "../plugin-messages";
import { postPluginMessage } from "../sandbox-request";
import { DEFAULT_APP_URL, hadLegacyFigmaSession, mergeSettings } from "../settings";
import { loadWorkspace } from "./connect-actions";
import { LEGACY_SESSION_MESSAGE, type PluginStore } from "./plugin-store";

function handleSandboxMessage(store: PluginStore, payload: SandboxToUiMessage | undefined) {
  if (payload?.type === "ready") {
    const merged = mergeSettings(payload.settings);
    const pages = payload.pages ?? [];
    const selectedPageIds = resolveSelectedPageIds(merged.selectedPageIds, pages);
    const nextSettings = { ...merged, selectedPageIds };
    const isInitialReady = !store.hasReceivedReady;
    store.hasReceivedReady = true;
    batch(() => {
      store.settings.value = nextSettings;
      if (payload.legacySessionCleared || hadLegacyFigmaSession(payload.settings)) {
        store.errorMessage.value = LEGACY_SESSION_MESSAGE;
      }
      store.file.value = payload.file;
      store.pages.value = pages;
      store.pageBinding.value = selectedPageIds.length === 1 ? payload.binding : null;
      store.booted.value = true;
      store.pagesLoading.value = false;
      if (isInitialReady && resourceAuthFromSettings(nextSettings)) {
        store.workspaceLoading.value = true;
      }
    });
    store.pageRef.current = selectedPageIds[0] ?? payload.file.pageId;
    if (selectedPageIds.join(",") !== merged.selectedPageIds.join(",")) {
      postPluginMessage({
        type: "storage-set",
        settings: { ...nextSettings, appUrl: DEFAULT_APP_URL },
      });
    }
    return;
  }

  if (payload?.type === "page-changed") {
    const pages = payload.pages ?? [];
    batch(() => {
      store.file.value = payload.file;
      store.pages.value = pages;
      const current = store.settings.value;
      store.settings.value = {
        ...current,
        selectedPageIds: resolveSelectedPageIds(
          normalizeSelectedPageIds(current.selectedPageIds, pages),
          pages,
        ),
      };
      store.pageBinding.value = null;
      store.pageJob.value = null;
      store.statusMessage.value = null;
    });
    store.pageRef.current = payload.file.pageId;
  }
}

/** Mirrors server state into the store whenever the connection, project or pages change. */
export function usePluginEffects(store: PluginStore) {
  const settings = store.settings.value;
  const file = store.file.value;
  const booted = store.booted.value;
  const showWorkflow = store.showWorkflowScreen.value;
  const showProject = store.showProjectScreen.value;
  const pageKey = store.selectedPageIds.value.join(",");
  const projectKey = store.projects.value.map((project) => project.id).join(",");
  const sourceLocale = store.sourceLocale.value;
  const pageJob = store.pageJob.value;
  const pageBinding = store.pageBinding.value;
  const workFilePageId =
    normalizeSelectedPageIds(store.selectedPageIds.value, store.pages.value)[0] ??
    file?.pageId ??
    null;

  useEffect(() => {
    store.pageRef.current = workFilePageId;
  }, [workFilePageId]);

  useEffect(() => {
    const listener = (event: MessageEvent<{ pluginMessage?: SandboxToUiMessage }>) =>
      handleSandboxMessage(store, event.data.pluginMessage);
    window.addEventListener("message", listener);
    postPluginMessage({ type: "boot" });
    return () => {
      window.removeEventListener("message", listener);
      store.dispose();
    };
  }, []);

  useEffect(() => {
    if (!booted || !store.auth.peek()) {
      store.workspaceLoading.value = false;
      return;
    }
    let cancelled = false;
    void loadWorkspace(store, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [booted, settings.accessToken, settings.connectionToken]);

  const statusInputsReady =
    showWorkflow &&
    Boolean(store.auth.peek()) &&
    Boolean(file) &&
    Boolean(settings.projectId) &&
    pageKey.length > 0 &&
    projectKey.length > 0;

  useEffect(() => {
    if (!statusInputsReady) {
      return;
    }
    let cancelled = false;
    store.refreshLocaleStatuses().catch(() => {
      if (!cancelled) {
        store.localeStatuses.value = [];
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    showWorkflow,
    settings.accessToken,
    settings.connectionToken,
    settings.projectId,
    file?.fileKey,
    pageKey,
    sourceLocale,
    projectKey,
  ]);

  useEffect(() => {
    if (!statusInputsReady || !settings.selectedLocale) {
      store.applyStatusLoading.value = false;
      return;
    }
    let cancelled = false;
    store.applyStatusLoading.value = true;
    store
      .refreshLocaleStatuses()
      .catch(() => {
        if (!cancelled) {
          store.localeStatuses.value = [];
        }
      })
      .finally(() => {
        if (!cancelled) {
          store.applyStatusLoading.value = false;
        }
      });
    return () => {
      cancelled = true;
      store.applyStatusLoading.value = false;
    };
  }, [
    showWorkflow,
    settings.projectId,
    settings.selectedLocale,
    pageKey,
    settings.accessToken,
    settings.connectionToken,
    file?.fileKey,
    projectKey,
  ]);

  useEffect(() => {
    const auth = store.auth.peek();
    const pageIds = store.selectedPageIds.peek();
    const projectId = settings.projectId.trim();
    if (!showWorkflow || !auth || !file || pageIds.length !== 1 || !projectId) {
      return;
    }
    let cancelled = false;
    const pageId = pageIds[0]!;
    const isStale = () => cancelled || store.pageRef.current !== pageId;

    async function hydratePageJob() {
      try {
        const { job } = await fetchCurrentFigmaJob({
          appUrl: settings.appUrl,
          auth: auth!,
          fileKey: file!.fileKey,
          pageId,
          projectId,
        });
        if (!job) {
          store.persistBinding(null, pageId);
          if (!isStale()) {
            store.pageJob.value = null;
          }
          return;
        }
        store.rememberPageJob(job, pageId);
        if (isStale()) {
          return;
        }
        if (job.status === "failed") {
          store.showToast(job.lastError || "Translation failed.", "critical");
        }
        if (!store.settings.peek().selectedLocale) {
          const nextLocale =
            job.targetLocales.find(Boolean) ?? Object.keys(job.translationsByLocale).find(Boolean);
          if (nextLocale) {
            store.updateSettings({ selectedLocale: nextLocale });
          }
        }
      } catch (error) {
        const binding = store.pageBinding.peek();
        if (binding?.jobId.trim() && binding.projectId === projectId) {
          try {
            const job = await getFigmaJob({
              appUrl: settings.appUrl,
              auth: auth!,
              jobId: binding.jobId,
            });
            store.rememberPageJob(job, pageId);
            return;
          } catch {
            // Keep the page binding; the stored job id stays as a fallback.
          }
        }
        if (!isStale()) {
          await store.reportBackgroundError(error, "Unable to load this page's status.");
        }
      }
    }

    void hydratePageJob();
    return () => {
      cancelled = true;
    };
  }, [
    showWorkflow,
    settings.accessToken,
    settings.connectionToken,
    settings.projectId,
    file?.fileKey,
    pageKey,
    pageBinding?.jobId,
    pageBinding?.projectId,
  ]);

  useEffect(() => {
    if (showProject) {
      store.errorMessage.value = null;
    }
  }, [showProject]);

  useEffect(() => {
    const auth = store.auth.peek();
    if (!showWorkflow || !pageJob || !isTranslatingJobStatus(pageJob.status) || !auth) {
      return;
    }
    let cancelled = false;
    const jobId = pageJob.jobId;
    const pageId = store.pageRef.current;

    async function refreshJob() {
      try {
        const job = await getFigmaJob({ appUrl: store.settings.peek().appUrl, auth: auth!, jobId });
        if (cancelled || !pageId) {
          return;
        }
        store.persistBinding(
          { projectId: job.projectId, jobId: job.jobId, sourcePath: job.sourcePath },
          pageId,
        );
        if (store.pageRef.current !== pageId) {
          return;
        }
        store.pageJob.value = job;
        if (isInFlightJobStatus(job.status)) {
          store.jobPollPulse.value += 1;
        } else if (job.status === "waiting_for_review") {
          store.showToast("Needs review. You can still pull the current translations.", "info");
        } else if (job.status === "failed") {
          store.showToast(job.lastError || "Translation failed.", "critical");
        }
      } catch (error) {
        if (!cancelled && pageId && store.pageRef.current === pageId) {
          await store.reportBackgroundError(error, "Unable to check translation progress.");
        }
      }
    }

    void refreshJob();
    const interval = window.setInterval(() => void refreshJob(), FIGMA_JOB_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [
    showWorkflow,
    pageJob?.jobId,
    pageJob?.status,
    settings.accessToken,
    settings.connectionToken,
  ]);
}
