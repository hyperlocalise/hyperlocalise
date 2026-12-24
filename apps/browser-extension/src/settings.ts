import type { CaptureMode } from "./capture/types";

/** What the extension remembers on this computer. Captured pages are never part of it. */
export type Settings = {
  apiKey: string;
  projectId: string;
  /** Empty for the project's main branch. */
  branch: string;
  filePath: string;
  tag: string;
  updateExisting: boolean;
  /** The language someone translates into on live pages. */
  targetLocale: string;
};

export const DEFAULT_SETTINGS: Settings = {
  apiKey: "",
  projectId: "",
  branch: "",
  filePath: "",
  tag: "",
  updateExisting: true,
  targetLocale: "",
};

export type HistoryEntry = {
  at: string;
  name: string;
  project: string;
  mode: CaptureMode;
  strings: number;
  updated: boolean;
};

const MAX_HISTORY = 50;

export async function loadSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get<{ settings?: Partial<Settings> }>("settings");
  return { ...DEFAULT_SETTINGS, ...settings };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ settings });
}

export async function loadHistory(): Promise<HistoryEntry[]> {
  const { history } = await chrome.storage.local.get<{ history?: HistoryEntry[] }>("history");
  return history ?? [];
}

export async function addToHistory(entry: HistoryEntry): Promise<HistoryEntry[]> {
  const history = [entry, ...(await loadHistory())].slice(0, MAX_HISTORY);
  await chrome.storage.local.set({ history });
  return history;
}

export async function clearHistory(): Promise<void> {
  await chrome.storage.local.remove("history");
}
