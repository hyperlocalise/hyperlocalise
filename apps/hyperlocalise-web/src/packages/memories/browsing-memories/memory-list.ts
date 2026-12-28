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
import type { ReactElement, ReactNode } from "react";

import { suggestedMemoryNameFromFilename } from "@/lib/memory/decode-import-file";

/** One translation memory in the list. */
export type MemoryListRow = {
  id: string;
  name: string;
  /** What the table shows below the name, also when there is no description. */
  description: string;
  /** The stored description, empty when there is none. */
  descriptionValue: string;
  source: "native" | "external_tms";
  externalProviderKind: string | null;
  /** The memory's page in the TMS. */
  externalUrl: string | null;
  /** Read live from a TMS, so its entries stay there and nothing here changes it. */
  isLive: boolean;
  localeCoverage: string[];
  /** The languages the entries are translated from. Empty for memories of a TMS. */
  sourceLocales: string[];
  /** The languages chosen for a workspace memory, before or besides those of its entries. */
  sourceLocale: string | null;
  targetLocales: string[];
  segmentCount: number | null;
  /** Shortened, such as "4.2k". */
  segmentCountLabel: string;
  /** What the person may do with it. Nothing while it is left out. */
  capabilities?: Record<"edit" | "export" | "delete", { allowed: boolean }>;
  projectCount: number | null;
  externalProjectId: string | null;
  externalProjectName: string | null;
  /** The project here that is linked to the one in the TMS. */
  projectLinkId: string | null;
};

/** The app makes the links, because it knows its addresses. */
export type MemoryListLinks = {
  memory: (props: { memoryId: string; children?: ReactNode }) => ReactElement;
  /** An empty link to the memory's page with its export open. */
  exportMemory: (memoryId: string) => ReactElement;
  /** An empty link to the memory's page with its import history open. */
  importHistory: (memoryId: string) => ReactElement;
  project: (props: { projectId: string; className: string }) => ReactElement;
  /** An empty link to the page where people connect a TMS. */
  integrations: ReactElement;
};

/** How loading the list goes. */
export type MemoryListQuery = {
  isLoading: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: Error | null;
  refetch?: () => void;
};

/** How many memories each source has. */
export type MemorySourceCounts = Record<MemoryListRow["source"], number>;

export type MemoryAccessFilter = "all" | "edit" | "view";

/** What narrows the library. A filter is "all" when it is off. */
export type MemoryLibraryFilters = {
  searchQuery: string;
  sourceFilter: string;
  providerFilter: string;
  syncFilter: string;
  /** The project that uses the memories. */
  projectFilter: string;
  /** A project of the TMS that is read live, instead of `projectFilter`. Empty for none. */
  tmsProjectFilter: string;
  accessFilter: MemoryAccessFilter;
  draftsOnly: boolean;
};

export const NO_MEMORY_FILTERS: MemoryLibraryFilters = {
  searchQuery: "",
  sourceFilter: "all",
  providerFilter: "all",
  syncFilter: "all",
  projectFilter: "all",
  tmsProjectFilter: "",
  accessFilter: "all",
  draftsOnly: false,
};

/** The form that makes a memory from a file. */
export type MemoryCreateForm = {
  name: string;
  description: string;
  importFile: File | null;
};

export type MemoryCreateErrors = {
  name?: string;
  importFile?: string;
};

export function emptyMemoryCreateForm(): MemoryCreateForm {
  return { name: "", description: "", importFile: null };
}

/**
 * The form with another import file, or none. A name suggested from the previous file goes with
 * that file; a name the person typed stays.
 */
export function withMemoryImportFile(form: MemoryCreateForm, file: File | null): MemoryCreateForm {
  const name = form.name.trim();
  const isSuggested =
    form.importFile !== null && name === suggestedMemoryNameFromFilename(form.importFile.name);
  const suggestedName = file ? suggestedMemoryNameFromFilename(file.name) : "";
  return { ...form, name: name && !isSuggested ? name : suggestedName, importFile: file };
}

const PROVIDER_LABELS: Record<string, string> = {
  crowdin: "Crowdin",
  smartling: "Smartling",
  phrase: "Phrase",
  lokalise: "Lokalise",
};

export function providerLabel(kind: string) {
  return PROVIDER_LABELS[kind] ?? kind;
}
