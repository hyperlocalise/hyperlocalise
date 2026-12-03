"use client";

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
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import type { GoSvcTmsLibraryResource } from "@/lib/go-svc/go-svc-tms-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { migrationApi, migrationsQueryKey } from "./migration-api";
import { MigrationStatusBadge } from "./migration-history-section";
import { migrationPageMessages as messages } from "./migration-page.messages";
import { latestMigrationByExternalId, type MigrationView } from "./migration-status";

type LibraryKind = "glossary" | "translation_memory";

type LibraryItem = GoSvcTmsLibraryResource & { kind: LibraryKind };

/** Glossaries need a source language; this is used when neither side names one. */
const DEFAULT_GLOSSARY_SOURCE_LOCALE = "en";

function itemKey(item: Pick<LibraryItem, "kind" | "externalId">) {
  return `${item.kind}:${item.externalId}`;
}

export function MigrationLibrarySection({
  organizationSlug,
  latest: latestMigrations,
  fallbackSourceLocale,
}: {
  organizationSlug: string;
  /** The latest move of each resource, from `GET /migrations`. */
  latest: MigrationView[];
  fallbackSourceLocale: string | null;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading: clientLoading } = useGoSvcClient();
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const libraryQuery = useQuery({
    queryKey: [...migrationsQueryKey(organizationSlug), "library"],
    enabled: !clientLoading,
    retry: false,
    queryFn: async () => {
      const [glossaries, memories] = await Promise.all([
        client.tms.listGlossaries(organizationSlug),
        client.tms.listTranslationMemories(organizationSlug),
      ]);
      const items: LibraryItem[] = [
        ...glossaries.glossaries.map((item) => ({ ...item, kind: "glossary" as const })),
        ...memories.memories.map((item) => ({ ...item, kind: "translation_memory" as const })),
      ];
      return { credentialId: glossaries.connection?.credentialId ?? null, items };
    },
  });

  const latest = useMemo(
    () => ({
      glossary: latestMigrationByExternalId(latestMigrations, "glossary"),
      translation_memory: latestMigrationByExternalId(latestMigrations, "translation_memory"),
    }),
    [latestMigrations],
  );

  const move = useMutation({
    mutationFn: async () => {
      const credentialId = libraryQuery.data?.credentialId;
      const items = (libraryQuery.data?.items ?? []).filter((item) => selected.has(itemKey(item)));
      if (!credentialId) throw new Error("migration_not_connected");
      let started = 0;
      let failed = 0;
      // One at a time: each creates a library and starts a background import.
      for (const item of items) {
        let targetId: string;
        try {
          targetId =
            item.kind === "glossary"
              ? await moveGlossary(item, credentialId)
              : await moveMemory(item, credentialId);
        } catch {
          failed += 1;
          continue;
        }
        // The import is running by now, so it counts as started even if recording it fails; the
        // only cost is the item not showing as moved.
        started += 1;
        await migrationApi()
          .library.$post({
            param: { organizationSlug },
            json: {
              resourceKind: item.kind,
              externalId: item.externalId,
              externalName: item.name,
              targetId,
            },
          })
          .catch(() => undefined);
      }
      return { started, failed };
    },
    onSuccess: async ({ started, failed }) => {
      setSelected(new Set());
      if (started > 0)
        toast.success(intl.formatMessage(messages.libraryStarted, { count: started }));
      if (failed > 0)
        toast.error(intl.formatMessage(messages.libraryPartlyFailed, { count: failed }));
      await queryClient.invalidateQueries({ queryKey: migrationsQueryKey(organizationSlug) });
    },
    onError: () => toast.error(intl.formatMessage(messages.actionFailed)),
  });

  async function moveGlossary(item: LibraryItem, credentialId: string) {
    const { glossary } = await client.glossary.create(organizationSlug, {
      name: item.name,
      sourceLocale: item.sourceLocale ?? fallbackSourceLocale ?? DEFAULT_GLOSSARY_SOURCE_LOCALE,
    });
    try {
      await client.tms.importGlossary(organizationSlug, glossary.id, {
        credentialId,
        externalId: item.externalId,
      });
    } catch (error) {
      // Don't leave an empty glossary behind for a retry to duplicate.
      await client.glossary.delete(organizationSlug, glossary.id).catch(() => undefined);
      throw error;
    }
    return glossary.id;
  }

  async function moveMemory(item: LibraryItem, credentialId: string) {
    const { memory } = await client.memory.create(organizationSlug, { name: item.name });
    try {
      await client.tms.importTranslationMemory(organizationSlug, memory.id, {
        credentialId,
        externalId: item.externalId,
      });
    } catch (error) {
      await client.memory.delete(organizationSlug, memory.id).catch(() => undefined);
      throw error;
    }
    return memory.id;
  }

  const items = libraryQuery.data?.items ?? [];

  return (
    <section aria-labelledby="migration-library-heading">
      <Rows spacing="3u">
        <div>
          <h2 id="migration-library-heading" className="text-base font-semibold">
            <FormattedMessage {...messages.libraryTitle} />
          </h2>
          <TypographyP className="mt-1" size="small" tone="subtle">
            <FormattedMessage {...messages.libraryDescription} />
          </TypographyP>
        </div>

        {libraryQuery.isLoading || clientLoading ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.loading} />
          </TypographyP>
        ) : libraryQuery.error instanceof GoSvcClientError &&
          libraryQuery.error.code === "tms_provider_unsupported" ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.libraryUnsupported} />
          </TypographyP>
        ) : libraryQuery.isError ? (
          <TypographyP size="small" weight="medium" tone="critical">
            <FormattedMessage {...messages.connectionFailed} />
          </TypographyP>
        ) : items.length === 0 ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.libraryEmpty} />
          </TypographyP>
        ) : (
          <>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {items.map((item) => {
                const key = itemKey(item);
                const moved = latest[item.kind].get(item.externalId);
                // Moving it again would make a second copy; a failed move can be retried.
                const alreadyMoved = moved !== undefined && moved.status !== "failed";
                const count = item.kind === "glossary" ? item.termCount : item.segmentCount;
                return (
                  <li key={key}>
                    <label className="flex items-center gap-3 px-4 py-3">
                      <Checkbox
                        checked={selected.has(key)}
                        disabled={alreadyMoved}
                        aria-label={intl.formatMessage(messages.selectLibraryItem, {
                          name: item.name,
                        })}
                        onCheckedChange={(checked) =>
                          setSelected((current) => {
                            const next = new Set(current);
                            if (checked === true) next.add(key);
                            else next.delete(key);
                            return next;
                          })
                        }
                      />
                      <div className="min-w-0 flex-1">
                        <TypographyP size="small" weight="medium" className="truncate">
                          {item.name}
                        </TypographyP>
                        <TypographyP size="small" tone="subtle">
                          <FormattedMessage
                            {...(item.kind === "glossary"
                              ? messages.glossaryKind
                              : messages.memoryKind)}
                          />
                          {typeof count === "number" ? (
                            <>
                              {" · "}
                              <FormattedMessage
                                {...(item.kind === "glossary"
                                  ? messages.termCount
                                  : messages.segmentCount)}
                                values={{ count }}
                              />
                            </>
                          ) : null}
                        </TypographyP>
                      </div>
                      {moved ? <MigrationStatusBadge migration={moved} /> : null}
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="flex justify-end">
              <Button
                type="button"
                disabled={selected.size === 0 || move.isPending}
                onClick={() => move.mutate()}
              >
                <FormattedMessage {...messages.moveLibrary} values={{ count: selected.size }} />
              </Button>
            </div>
          </>
        )}
      </Rows>
    </section>
  );
}
