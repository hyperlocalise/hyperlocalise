import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";

import {
  ApiError,
  HyperlocaliseClient,
  MAX_STRINGS,
  type Branch,
  type Project,
} from "../api/client";
import { StringIndex } from "../page/match-strings";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from "../settings";

const NO_STRINGS = new StringIndex([]);

export type ProjectState = ReturnType<typeof useProject>;

/** The workspace key, the chosen project and its strings. */
export function useProject() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [index, setIndex] = useState<StringIndex>(NO_STRINGS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [cutShort, setCutShort] = useState(0);
  const settingsRef = useRef(settings);

  const { apiKey, projectId, branch, filePath, tag } = settings;
  const client = useMemo(() => (apiKey ? new HyperlocaliseClient(apiKey) : null), [apiKey]);

  const change = useCallback((next: Partial<Settings>) => {
    settingsRef.current = { ...settingsRef.current, ...next };
    setSettings(settingsRef.current);
    void saveSettings(settingsRef.current);
  }, []);

  useEffect(() => {
    void loadSettings().then((stored) => {
      settingsRef.current = stored;
      setSettings(stored);
    });
  }, []);

  useEffect(() => {
    setProjects(null);
    setError("");
    if (!client) return undefined;
    let current = true;
    client.projects().then(
      (found) => current && setProjects(found),
      (cause: unknown) => current && setError(errorText(cause)),
    );
    return () => {
      current = false;
    };
  }, [client]);

  const project = projects?.find(({ id }) => id === projectId) ?? null;
  const loadedId = project?.id;

  useEffect(() => {
    setBranches(null);
    if (!client || !loadedId) return undefined;
    let current = true;
    client.branches(loadedId).then(
      (found) => current && setBranches(found),
      // Without the list, the capture goes to the main branch.
      () => current && setBranches([]),
    );
    return () => {
      current = false;
    };
  }, [client, loadedId]);

  const branchName = branch || (branches?.find(({ isDefault }) => isDefault)?.name ?? null);
  const branchesLoaded = branches !== null;

  useEffect(() => {
    setIndex(NO_STRINGS);
    setCutShort(0);
    if (!client || !loadedId || !branchesLoaded) return undefined;
    let current = true;
    setLoading(true);
    setError("");
    client
      .strings(loadedId, branchName, { filePath, tag })
      .then(
        ({ strings, total }) => {
          if (!current) return;
          setIndex(new StringIndex(strings));
          setCutShort(total > MAX_STRINGS ? total : 0);
        },
        (cause: unknown) => current && setError(errorText(cause)),
      )
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [client, loadedId, branchesLoaded, branchName, filePath, tag]);

  return {
    settings,
    change,
    client,
    projects,
    project,
    branches: branches ?? [],
    index,
    loading,
    error,
    cutShort,
  };
}

export function errorText(cause: unknown): string {
  if (cause instanceof ApiError || cause instanceof Error) return cause.message;
  return "Something went wrong. Try again.";
}
