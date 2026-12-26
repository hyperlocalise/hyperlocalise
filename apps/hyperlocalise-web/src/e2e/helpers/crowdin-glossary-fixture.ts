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
import { randomInt, randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import {
  encryptProviderCredential,
  unwrapProviderCredentialCrypto,
} from "@/lib/security/provider-credential-crypto";

/** The test controls of docker/crowdin-mock-e2e/server.mjs, published on the host. */
export const CROWDIN_MOCK_CONTROL_URL = process.env.E2E_CROWDIN_MOCK_URL ?? "http://localhost:4050";

/** The Crowdin API base URL a seeded connection saves. Only the stack resolves this host. */
export const CROWDIN_MOCK_BASE_URL = "https://api.crowdin-mock.test/api/v2";

export type CrowdinMockMode =
  | "normal"
  | "empty"
  | "fail"
  | "unauthorized"
  | "read-only"
  | "export-fail"
  | "export-forbidden";

export type CrowdinMockTranslation = {
  id: number;
  stringId: number;
  languageId: string;
  text: string;
};

export type CrowdinMockMember = { id: number; username: string; fullName?: string; role?: string };

export type CrowdinMockTask = {
  id: number;
  title: string;
  description?: string;
  /** 0: translate, 1: proofread. */
  type?: 0 | 1;
  status: "todo" | "in_progress" | "done" | "closed" | "review";
  targetLanguageId: string;
  fileIds: number[];
  /** Crowdin keeps an assignee who has left the project, so they may be missing from `members`. */
  assignees?: { id: number; username: string }[];
  /** ISO 8601 date and time. */
  deadline?: string;
};

/** A Crowdin project. The glossary flows need only its id and name. */
export type CrowdinMockProject = {
  id: number;
  name: string;
  sourceLanguageId?: string;
  targetLanguageIds?: string[];
  branches?: { id: number; name: string }[];
  directories?: { id: number; name: string; branchId?: number; directoryId?: number }[];
  files?: { id: number; name: string; type?: string; branchId?: number; directoryId?: number }[];
  strings?: {
    id: number;
    fileId: number;
    identifier: string;
    text: string;
    context?: string;
    isHidden?: boolean;
  }[];
  translations?: CrowdinMockTranslation[];
  approvals?: { id: number; translationId: number }[];
  members?: CrowdinMockMember[];
  tasks?: CrowdinMockTask[];
  /** How often the app has to ask before a pre-translation is finished. Once when left out. */
  preTranslationPolls?: number;
};

export type CrowdinMockTerm = {
  id: number;
  conceptId: number;
  languageId: string;
  text: string;
  /** "preferred" when left out. */
  status?: "preferred" | "admitted" | "not recommended" | "obsolete";
};

export type CrowdinMockGlossary = {
  id: number;
  name: string;
  description: string;
  languageId: string;
  languageIds: string[];
  projectIds: number[];
  createdAt: string;
  concepts: { id: number; definition: string }[];
  terms: CrowdinMockTerm[];
};

/** A Crowdin translation memory. A segment holds a text for each language it is translated in. */
export type CrowdinMockMemory = {
  id: number;
  name: string;
  languageId: string;
  languageIds: string[];
  segments: { id: number; texts: Record<string, string> }[];
  /** How often the app has to ask before an export is ready. Once when left out. */
  exportPolls?: number;
};

export type CrowdinMockData = {
  projects: CrowdinMockProject[];
  glossaries: CrowdinMockGlossary[];
  memories?: CrowdinMockMemory[];
  /** The member whose token it is. Only their own list of tasks needs it. */
  userId?: number;
  /** The profile of the token's owner. Only connecting in the browser needs it. */
  user?: { id: number; username: string; email: string; fullName: string };
  /** The OAuth app this person signs in to. */
  oauthApp?: {
    clientId: string;
    clientSecret: string;
    /** How long an access token lasts. Two hours when left out. */
    accessTokenSeconds?: number;
  };
};

/** An API request the mock received with a connection's token. */
export type CrowdinMockRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  /** The JSON body of a write. */
  body?: unknown;
};

/** A Crowdin concept with its source term and its translations. */
export type CrowdinConcept = {
  id: number;
  source: string;
  german: string;
  french: string;
};

/**
 * One Crowdin account: two projects, a glossary linked to the first and another linked to the
 * second. The names hold a suffix of their own, and the numeric ids are random, so a search or a
 * link can only match this test's resources.
 */
export function buildCrowdinAccount() {
  const suffix = randomUUID().slice(0, 8);
  // Crowdin ids are positive integers. go-svc refuses any other form in a live glossary id.
  const base = randomInt(100_000, 900_000);
  const storefront: CrowdinMockProject = { id: base + 1, name: `Storefront app ${suffix}` };
  const support: CrowdinMockProject = { id: base + 2, name: `Support centre ${suffix}` };

  const concepts: CrowdinConcept[] = [
    {
      id: 1,
      source: `Velmoracart ${suffix}`,
      german: `Velmora-Kasse ${suffix}`,
      french: `Panier velmora ${suffix}`,
    },
    {
      id: 2,
      source: `Quindleship ${suffix}`,
      german: `Quindle-Versand ${suffix}`,
      french: `Livraison quindle ${suffix}`,
    },
  ];
  const glossary = crowdinGlossary({
    id: base + 11,
    name: `Crowdin storefront terms ${suffix}`,
    projectId: storefront.id,
    concepts,
    termIdBase: base * 10,
  });
  const otherGlossary = crowdinGlossary({
    id: base + 12,
    name: `Crowdin support terms ${suffix}`,
    projectId: support.id,
    concepts: [
      {
        id: 1,
        source: `Helpdeskor ${suffix}`,
        german: `Helpdeskor-DE ${suffix}`,
        french: `Helpdeskor-FR ${suffix}`,
      },
    ],
    termIdBase: base * 10 + 5,
  });

  return {
    suffix,
    storefront,
    support,
    glossary,
    otherGlossary,
    concepts,
    data: { projects: [storefront, support], glossaries: [glossary, otherGlossary] },
  };
}

export type CrowdinAccount = ReturnType<typeof buildCrowdinAccount>;

function crowdinGlossary(input: {
  id: number;
  name: string;
  projectId: number;
  concepts: CrowdinConcept[];
  termIdBase: number;
}): CrowdinMockGlossary {
  let termId = input.termIdBase;
  return {
    id: input.id,
    name: input.name,
    description: `Glossary of ${input.name}`,
    languageId: "en",
    languageIds: ["de", "fr"],
    projectIds: [input.projectId],
    createdAt: "2026-12-01T00:00:00+00:00",
    concepts: input.concepts.map((concept) => ({
      id: concept.id,
      definition: `Definition of ${concept.source}`,
    })),
    terms: input.concepts.flatMap((concept) => [
      { id: ++termId, conceptId: concept.id, languageId: "en", text: concept.source },
      { id: ++termId, conceptId: concept.id, languageId: "de", text: concept.german },
      { id: ++termId, conceptId: concept.id, languageId: "fr", text: concept.french },
    ]),
  };
}

/** The app's id of a live Crowdin glossary, as its links and go-svc routes use it. */
export function liveGlossaryId(glossary: { id: number }) {
  return `crowdin:glossary:${glossary.id}`;
}

function encrypt(plaintext: string) {
  const encrypted = unwrapProviderCredentialCrypto(encryptProviderCredential(plaintext));
  return {
    encryptionAlgorithm: encrypted.algorithm,
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    authTag: encrypted.authTag,
    keyVersion: encrypted.keyVersion,
  };
}

/**
 * Connects the workspace to the Crowdin mock as the setup page does with a personal access token:
 * a workspace credential at the mock's base URL, and a connection for each person who will browse,
 * all with one token. The mock then answers that token with `data`. Every person must have signed
 * in once, so their user row exists.
 */
export async function seedCrowdinConnection(input: {
  organizationId: string;
  userIds: readonly string[];
  data: CrowdinMockData;
}) {
  const token = `e2e-crowdin-${randomUUID()}`;
  await loadCrowdinAccount(token, input.data);

  // A workspace has one TMS: setup removes the others.
  await db
    .delete(schema.organizationExternalTmsProviderCredentials)
    .where(
      eq(schema.organizationExternalTmsProviderCredentials.organizationId, input.organizationId),
    );
  const [credential] = await db
    .insert(schema.organizationExternalTmsProviderCredentials)
    .values({
      organizationId: input.organizationId,
      createdByUserId: input.userIds[0],
      updatedByUserId: input.userIds[0],
      providerKind: "crowdin",
      displayName: "Crowdin",
      authMode: "pat",
      region: null,
      baseUrl: CROWDIN_MOCK_BASE_URL,
      validationStatus: "connected",
      lastValidatedAt: new Date(),
      maskedSecretSuffix: "pat",
      // The workspace row of a personal-token connection holds no token, only this marker.
      ...encrypt(JSON.stringify({ kind: "crowdin_pat" })),
    })
    .returning({ id: schema.organizationExternalTmsProviderCredentials.id });

  for (const [index, userId] of input.userIds.entries()) {
    await db.insert(schema.crowdinUserConnections).values({
      organizationId: input.organizationId,
      userId,
      providerCredentialId: credential!.id,
      // Unique within the workspace.
      crowdinUserId: randomInt(1_000_000, 9_000_000) * 10 + index,
      username: `e2e-crowdin-${index}`,
      authMode: "pat",
      oauthExpiresAt: null,
      ...encrypt(token),
    });
  }

  return { token, credentialId: credential!.id };
}

async function control(method: "PUT" | "GET" | "DELETE", path: string, body?: unknown) {
  const response = await fetch(`${CROWDIN_MOCK_CONTROL_URL}${path}`, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`crowdin-mock ${method} ${path} returned ${response.status}`);
  }
  return response;
}

/** Gives the mock the projects and glossaries of the account behind this token. */
export async function loadCrowdinAccount(token: string, data: CrowdinMockData) {
  await control("PUT", `/connections/${encodeURIComponent(token)}`, data);
}

/**
 * "empty": the account has no glossaries. "fail": every Crowdin call answers 503. "export-fail":
 * glossary and memory exports start but end as failed. "export-forbidden": Crowdin refuses to start
 * them. In both, everything else works.
 */
export async function setCrowdinMode(token: string, mode: CrowdinMockMode) {
  await control("PUT", `/connections/${encodeURIComponent(token)}/mode`, { mode });
}

/** Moves tasks on, as the people who work on them in Crowdin do. */
export async function setCrowdinTaskStatus(
  token: string,
  ids: readonly number[],
  status: CrowdinMockTask["status"],
) {
  await control("PUT", `/connections/${encodeURIComponent(token)}/tasks`, { ids, status });
}

/** Every Crowdin API request the app made with this token, oldest first. */
export async function readCrowdinRequests(token: string): Promise<CrowdinMockRequest[]> {
  const response = await control("GET", `/connections/${encodeURIComponent(token)}/requests`);
  const body = (await response.json()) as { requests: CrowdinMockRequest[] };
  return body.requests;
}

/** The projects of the account behind this token as Crowdin holds them now, the app's edits included. */
export async function readCrowdinProjects(token: string): Promise<Required<CrowdinMockProject>[]> {
  const response = await control("GET", `/connections/${encodeURIComponent(token)}/projects`);
  const body = (await response.json()) as { projects: Required<CrowdinMockProject>[] };
  return body.projects;
}

/** Forgets the token, so the mock answers it with 401 as Crowdin does for a revoked token. */
export async function forgetCrowdinAccount(token: string) {
  await control("DELETE", `/connections/${encodeURIComponent(token)}`);
}

/** Local glossaries made from this Crowdin glossary, by an import or a sync. There must be none. */
export async function countLocalCopies(organizationId: string, externalGlossaryId: number) {
  const rows = await db
    .select({ id: schema.glossaries.id })
    .from(schema.glossaries)
    .where(
      and(
        eq(schema.glossaries.organizationId, organizationId),
        eq(schema.glossaries.externalGlossaryId, String(externalGlossaryId)),
      ),
    );
  return rows.length;
}

/** The workspace's glossary import and export runs. A Crowdin import would start one. */
export async function countGlossaryRuns(organizationId: string) {
  const rows = await db
    .select({ id: schema.glossaryImportRuns.id })
    .from(schema.glossaryImportRuns)
    .where(eq(schema.glossaryImportRuns.organizationId, organizationId));
  return rows.length;
}
