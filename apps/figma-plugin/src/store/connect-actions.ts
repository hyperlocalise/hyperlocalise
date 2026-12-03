import { batch } from "@preact/signals";

import {
  buildFigmaAuthorizeUrl,
  createFigmaOauthHandoff,
  createPkceChallenge,
  createPkceVerifier,
  exchangeFigmaAuthorizationCode,
  fetchFigmaIntegrationHealth,
  figmaOAuthRedirectUri,
  pollFigmaOauthHandoff,
} from "../figma-oauth";
import { fetchFigmaSession, resourceAuthFromSettings } from "../hyperlocalise-client";
import { defaultSelectedLocale } from "../locale-label";
import { resolvePersistedProjectId } from "../settings";
import { clearConnection, type PluginStore } from "./plugin-store";

type Credentials = {
  accessToken: string | null;
  refreshToken: string | null;
  connectionToken: string | null;
};

async function completeConnectSession(store: PluginStore, credentials: Credentials) {
  const auth = resourceAuthFromSettings(credentials);
  if (!auth) {
    throw new Error("Connect credentials are missing.");
  }
  const session = await fetchFigmaSession({ appUrl: store.settings.value.appUrl, auth });
  store.updateSettings({
    ...credentials,
    personalAccessToken: null,
    userEmail: null,
    organizationSlug: session.organization.slug ?? "",
    organizationName: session.organization.name,
  });
  store.tokenDraft.value = "";
  store.showToast("Connected.");
}

export function connectWithOauth(store: PluginStore) {
  return store.runAction("login", async () => {
    const { appUrl } = store.settings.value;
    const health = await fetchFigmaIntegrationHealth(appUrl);
    const clientId = health.figmaOauthClientId?.trim();
    if (!health.figmaOauthConfigured || !clientId) {
      throw new Error(
        store.allowConnectionToken.value
          ? "OAuth is not configured. Paste a connection token instead."
          : "OAuth is not configured on this Hyperlocalise deployment.",
      );
    }

    const handoff = await createFigmaOauthHandoff(appUrl);
    const verifier = createPkceVerifier();
    const codeChallenge = await createPkceChallenge(verifier);
    const redirectUri = figmaOAuthRedirectUri(appUrl);
    const authorizeUrl = buildFigmaAuthorizeUrl({
      appUrl,
      clientId,
      redirectUri,
      codeChallenge,
      state: handoff.writeKey,
    });

    // window.open returns null inside the Figma plugin iframe; open in the browser instead.
    store.openExternal(authorizeUrl);

    const abort = new AbortController();
    store.signInAbort = abort;
    store.signInUrl.value = authorizeUrl;
    let callback: Awaited<ReturnType<typeof pollFigmaOauthHandoff>>;
    try {
      callback = await pollFigmaOauthHandoff({
        appUrl,
        readKey: handoff.readKey,
        signal: abort.signal,
      });
    } catch (error) {
      if (abort.signal.aborted) {
        return;
      }
      throw error;
    } finally {
      store.signInAbort = null;
      store.signInUrl.value = null;
    }
    if ("error" in callback) {
      throw new Error(callback.errorDescription ?? "Hyperlocalise sign-in was cancelled.");
    }

    const tokens = await exchangeFigmaAuthorizationCode({
      appUrl,
      clientId,
      code: callback.code,
      codeVerifier: verifier,
      redirectUri,
    });
    await completeConnectSession(store, {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      connectionToken: null,
    });
  });
}

export function reopenSignIn(store: PluginStore) {
  const url = store.signInUrl.value;
  if (url) {
    store.openExternal(url);
  }
}

export function cancelSignIn(store: PluginStore) {
  store.signInAbort?.abort();
}

export function connectWithToken(store: PluginStore) {
  return store.runAction("login", async () => {
    if (!store.allowConnectionToken.value) {
      throw new Error("Connection tokens are only available when developing against localhost.");
    }
    const connectionToken = store.tokenDraft.value.trim();
    if (!connectionToken) {
      throw new Error("Paste a connection token from Integrations to connect.");
    }
    await completeConnectSession(store, {
      accessToken: null,
      refreshToken: null,
      connectionToken,
    });
  });
}

export function disconnect(store: PluginStore) {
  batch(() => {
    store.persistSettings({
      ...clearConnection(store.settings.value),
      lastJobId: null,
      projectId: "",
      appliedLocaleByPage: {},
    });
    store.pickingProject.value = false;
    store.tokenDraft.value = "";
    store.projects.value = [];
    store.pageJob.value = null;
    store.localeStatuses.value = [];
    store.uploadPreview.value = null;
    store.workflowTab.value = "translate";
  });
  store.showToast("Disconnected.", "info");
}

export function changeProject(store: PluginStore, projectId: string) {
  return store.runAction("bind", async () => {
    if (!store.auth.value) {
      throw new Error("Connect first.");
    }
    const project = store.projects.value.find((item) => item.id === projectId);
    if (!project) {
      throw new Error("Project was not found.");
    }
    batch(() => {
      store.pageJob.value = null;
      store.pageBinding.value = null;
      store.updateSettings({
        projectId,
        lastJobId: null,
        selectedLocale: defaultSelectedLocale(project, store.settings.value.selectedLocale),
        appliedLocaleByPage: {},
      });
    });
    await store.refreshLocaleStatuses({ projectId, project });
    store.pickingProject.value = false;
  });
}

export async function reloadProjects(store: PluginStore) {
  const auth = store.auth.value;
  if (!auth || store.projectsReloading.value) {
    return;
  }
  store.projectsReloading.value = true;
  try {
    const session = await fetchFigmaSession({ appUrl: store.settings.value.appUrl, auth });
    store.projects.value = session.projects;
  } catch (error) {
    store.showToast(error instanceof Error ? error.message : "Unable to reload projects.", "warn");
  } finally {
    store.projectsReloading.value = false;
  }
}

export async function reloadLanguages(store: PluginStore) {
  const auth = store.auth.value;
  if (!auth) {
    return;
  }
  store.localesLoading.value = true;
  try {
    const session = await fetchFigmaSession({ appUrl: store.settings.value.appUrl, auth });
    store.projects.value = session.projects;
    const settings = store.settings.value;
    const projectId = resolvePersistedProjectId(settings.projectId, session.projects);
    const project = session.projects.find((entry) => entry.id === projectId) ?? null;
    store.updateSettings({
      organizationSlug: session.organization.slug ?? "",
      organizationName: session.organization.name,
      projectId,
      selectedLocale: defaultSelectedLocale(project, settings.selectedLocale),
    });
    await store.refreshLocaleStatuses({ projectId, project });
  } catch (error) {
    await store.handleActionError(error, "warn");
  } finally {
    store.localesLoading.value = false;
  }
}

/**
 * Loads projects for a stored connection. An expired token is renewed through the store's
 * shared refresh; the new token re-runs this load.
 */
export async function loadWorkspace(store: PluginStore, isCancelled: () => boolean) {
  const auth = store.auth.value;
  if (!auth) {
    return;
  }
  const settings = store.settings.value;
  store.workspaceLoading.value = true;
  try {
    const session = await fetchFigmaSession({ appUrl: settings.appUrl, auth });
    if (!isCancelled()) {
      store.applyLoadedSession(session, store.settings.value);
    }
  } catch (error) {
    if (!isCancelled()) {
      await store.reportBackgroundError(error, "Unable to load your workspace. Try reloading.");
    }
  } finally {
    if (!isCancelled()) {
      store.workspaceLoading.value = false;
    }
  }
}
