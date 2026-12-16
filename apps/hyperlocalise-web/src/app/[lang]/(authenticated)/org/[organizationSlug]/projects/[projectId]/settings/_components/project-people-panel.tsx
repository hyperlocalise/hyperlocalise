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
"use client";

import { type FormEvent, useEffect, useId, useMemo, useState } from "react";
import { PencilSimpleIcon, PlusIcon, TrashIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type {
  ProjectGrant,
  ProjectGrantList,
  ProjectGrantRole,
} from "@/lib/go-svc/go-svc-project-grant-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { projectPeoplePanelMessages as messages } from "./project-people-panel.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

const GRANT_ROLES: ProjectGrantRole[] = ["viewer", "translator", "reviewer", "manager"];

const ROLE_LABELS = {
  viewer: messages.roleViewer,
  translator: messages.roleTranslator,
  reviewer: messages.roleReviewer,
  manager: messages.roleManager,
} as const satisfies Record<ProjectGrantRole, typeof messages.roleViewer>;

const ROLE_DESCRIPTIONS = {
  viewer: messages.roleViewerDescription,
  translator: messages.roleTranslatorDescription,
  reviewer: messages.roleReviewerDescription,
  manager: messages.roleManagerDescription,
} as const satisfies Record<ProjectGrantRole, typeof messages.roleViewer>;

type PrincipalKind = "team" | "user";

type GrantFormInput = {
  principalKind: PrincipalKind;
  principalId: string;
  role: ProjectGrantRole;
  locales: string[];
};

export function projectGrantsQueryKey(organizationSlug: string, projectId: string) {
  return ["project-access-grants", organizationSlug, projectId] as const;
}

export function grantPrincipalName(grant: ProjectGrant): string {
  if (grant.principal.kind === "team") {
    return grant.principal.teamName;
  }
  const fullName = [grant.principal.firstName, grant.principal.lastName]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(" ");
  return fullName || grant.principal.email;
}

function isForbiddenOrMissing(error: unknown) {
  const cause = error instanceof Error ? error.cause : null;
  return cause instanceof GoSvcClientError && (cause.status === 403 || cause.status === 404);
}

export function ProjectPeoplePanel({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [dialogGrant, setDialogGrant] = useState<ProjectGrant | "new" | null>(null);
  const [removingGrant, setRemovingGrant] = useState<ProjectGrant | null>(null);
  const queryKey = projectGrantsQueryKey(organizationSlug, projectId);

  const grantsQuery = useQuery({
    queryKey,
    enabled: !loading,
    retry: (count, error) => !isForbiddenOrMissing(error) && count < 2,
    queryFn: async (): Promise<ProjectGrantList> => {
      try {
        return await client.projectGrant.list(organizationSlug, projectId);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  const teamsQuery = useQuery({
    queryKey: ["workspace-teams", organizationSlug, "project-people"],
    enabled: !loading && dialogGrant === "new",
    queryFn: async () => (await client.team.list(organizationSlug)).teams,
  });

  const directoryQuery = useQuery({
    queryKey: ["team-member-directory", organizationSlug, "project-people"],
    enabled: !loading && dialogGrant === "new",
    queryFn: async () => (await client.team.memberDirectory(organizationSlug)).members,
  });

  const saveGrant = useMutation({
    mutationFn: async (input: GrantFormInput & { grantId?: string }) => {
      if (input.grantId) {
        return client.projectGrant.update(organizationSlug, projectId, input.grantId, {
          role: input.role,
          locales: input.locales,
        });
      }
      return client.projectGrant.create(
        organizationSlug,
        projectId,
        input.principalKind === "team"
          ? { teamId: input.principalId, role: input.role, locales: input.locales }
          : { workosUserId: input.principalId, role: input.role, locales: input.locales },
      );
    },
    onSuccess: async () => {
      setDialogGrant(null);
      await queryClient.invalidateQueries({ queryKey });
      toast.success(intl.formatMessage(messages.saved));
    },
    onError: (error) => {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed)));
    },
  });

  const removeGrant = useMutation({
    mutationFn: (grant: ProjectGrant) =>
      client.projectGrant.delete(organizationSlug, projectId, grant.id),
    onSuccess: async () => {
      setRemovingGrant(null);
      await queryClient.invalidateQueries({ queryKey });
      toast.success(intl.formatMessage(messages.removed));
    },
    onError: (error) => {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.removeFailed)));
    },
  });

  const data = grantsQuery.data;
  const cannotManage = grantsQuery.isError && isForbiddenOrMissing(grantsQuery.error);

  const shareableTeams = useMemo(() => {
    const shared = new Set(
      (data?.grants ?? []).flatMap((grant) =>
        grant.principal.kind === "team" ? [grant.principal.teamId] : [],
      ),
    );
    return (teamsQuery.data ?? []).filter(
      (team) => !team.isVendor && team.id !== data?.owningTeam?.id && !shared.has(team.id),
    );
  }, [data, teamsQuery.data]);

  const shareablePeople = useMemo(() => {
    const shared = new Set(
      (data?.grants ?? []).flatMap((grant) =>
        grant.principal.kind === "user" ? [grant.principal.workosUserId] : [],
      ),
    );
    return (directoryQuery.data ?? []).filter((member) => !shared.has(member.workosUserId));
  }, [data, directoryQuery.data]);

  return (
    <section className="grid gap-4 rounded-lg border border-border bg-muted p-4">
      <ProjectSettingsSectionHeading
        icon={UsersThreeIcon}
        tone="grove"
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
        actions={
          data ? (
            <Button type="button" size="sm" onClick={() => setDialogGrant("new")}>
              <PlusIcon />
              <FormattedMessage {...messages.share} />
            </Button>
          ) : undefined
        }
      />

      {grantsQuery.isPending ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : cannotManage ? (
        <p className="text-sm text-muted-foreground">
          <FormattedMessage {...messages.notManager} />
        </p>
      ) : grantsQuery.isError ? (
        <p className="text-sm text-destructive">{grantsQuery.error.message}</p>
      ) : data ? (
        <>
          {data.owningTeam ? (
            <div className="grid gap-1">
              <span className="text-xs font-medium text-muted-foreground">
                <FormattedMessage {...messages.owningTeamLabel} />
              </span>
              <Link
                href={`/org/${organizationSlug}/settings/teams/${data.owningTeam.id}`}
                className="flex w-fit items-center gap-2 text-sm font-medium hover:underline"
              >
                <UsersThreeIcon className="size-4" />
                {data.owningTeam.name}
              </Link>
              <span className="text-xs text-muted-foreground">
                <FormattedMessage {...messages.owningTeamHint} />
              </span>
            </div>
          ) : null}

          <div className="grid gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              <FormattedMessage {...messages.sharedWithLabel} />
            </span>
            {data.grants.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                <FormattedMessage {...messages.empty} />
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border bg-background">
                {data.grants.map((grant) => (
                  <li key={grant.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                    <div className="grid min-w-0 flex-1 gap-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">
                          {grantPrincipalName(grant)}
                        </span>
                        <Badge variant="outline">
                          <FormattedMessage
                            {...(grant.principal.kind === "team"
                              ? messages.teamBadge
                              : messages.personBadge)}
                          />
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                        <span>{intl.formatMessage(ROLE_LABELS[grant.role])}</span>
                        <span aria-hidden>·</span>
                        <GrantLocales locales={grant.locales} intl={intl} />
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setDialogGrant(grant)}
                    >
                      <PencilSimpleIcon />
                      <FormattedMessage {...messages.edit} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setRemovingGrant(grant)}
                    >
                      <TrashIcon />
                      <FormattedMessage {...messages.remove} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}

      {data && dialogGrant ? (
        <ProjectGrantDialog
          key={dialogGrant === "new" ? "new" : dialogGrant.id}
          grant={dialogGrant === "new" ? null : dialogGrant}
          targetLocales={data.targetLocales}
          teams={shareableTeams.map((team) => ({ id: team.id, label: team.name }))}
          people={shareablePeople.map((member) => ({
            id: member.workosUserId,
            label: member.email,
          }))}
          isSaving={saveGrant.isPending}
          onOpenChange={(open) => {
            if (!open) setDialogGrant(null);
          }}
          onSubmit={(input) =>
            saveGrant.mutate({
              ...input,
              grantId: dialogGrant === "new" ? undefined : dialogGrant.id,
            })
          }
        />
      ) : null}

      <AlertDialog
        open={removingGrant !== null}
        onOpenChange={(open) => {
          if (!open && !removeGrant.isPending) setRemovingGrant(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.removeTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage
                {...messages.removeDescription}
                values={{ name: removingGrant ? grantPrincipalName(removingGrant) : "" }}
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removeGrant.isPending}>
              <FormattedMessage {...messages.cancel} />
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={removeGrant.isPending}
              onClick={() => {
                if (removingGrant) removeGrant.mutate(removingGrant);
              }}
            >
              {removeGrant.isPending ? <Spinner /> : null}
              <FormattedMessage {...messages.remove} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function GrantLocales({ locales, intl }: { locales: string[]; intl: IntlShape }) {
  if (locales.length === 0) {
    return <span>{intl.formatMessage(messages.allLanguages)}</span>;
  }
  return (
    <>
      {locales.map((locale) => (
        <Badge key={locale} variant="secondary" className="font-mono">
          {locale}
        </Badge>
      ))}
    </>
  );
}

type PrincipalOption = { id: string; label: string };

function ProjectGrantDialog({
  grant,
  targetLocales,
  teams,
  people,
  isSaving,
  onOpenChange,
  onSubmit,
}: {
  grant: ProjectGrant | null;
  targetLocales: string[];
  teams: PrincipalOption[];
  people: PrincipalOption[];
  isSaving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: GrantFormInput) => void;
}) {
  const intl = useIntl();
  const principalId = useId();
  const roleId = useId();
  const kindLabelId = useId();
  const [principalKind, setPrincipalKind] = useState<PrincipalKind>(
    grant?.principal.kind ?? "team",
  );
  const [selectedId, setSelectedId] = useState("");
  const [role, setRole] = useState<ProjectGrantRole>(grant?.role ?? "translator");
  const [locales, setLocales] = useState<string[]>(grant?.locales ?? []);
  const options = principalKind === "team" ? teams : people;

  useEffect(() => {
    if (!grant && !options.some((option) => option.id === selectedId)) {
      setSelectedId(options[0]?.id ?? "");
    }
  }, [grant, options, selectedId]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!grant && !selectedId) return;
    onSubmit({ principalKind, principalId: selectedId, role, locales });
  }

  function toggleLocale(locale: string, checked: boolean) {
    setLocales((current) =>
      checked ? [...new Set([...current, locale])] : current.filter((item) => item !== locale),
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && isSaving) return;
        onOpenChange(open);
      }}
    >
      <DialogContent className="border-border bg-background text-foreground sm:max-w-md">
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage
                {...(grant ? messages.dialogTitleEdit : messages.dialogTitleCreate)}
              />
            </DialogTitle>
            <DialogDescription>
              {grant ? grantPrincipalName(grant) : intl.formatMessage(messages.dialogDescription)}
            </DialogDescription>
          </DialogHeader>

          {grant ? null : (
            <>
              <Field>
                <FieldLabel id={kindLabelId}>
                  <FormattedMessage {...messages.principalKindLabel} />
                </FieldLabel>
                <ToggleGroup<PrincipalKind>
                  size="sm"
                  value={[principalKind]}
                  disabled={isSaving}
                  aria-labelledby={kindLabelId}
                  onValueChange={(next) => {
                    const [choice] = next;
                    if (choice) {
                      setPrincipalKind(choice);
                      setSelectedId("");
                    }
                  }}
                >
                  <ToggleGroupItem<PrincipalKind> value="team">
                    <FormattedMessage {...messages.principalTeam} />
                  </ToggleGroupItem>
                  <ToggleGroupItem<PrincipalKind> value="user">
                    <FormattedMessage {...messages.principalPerson} />
                  </ToggleGroupItem>
                </ToggleGroup>
              </Field>
              <Field>
                <FieldLabel htmlFor={principalId}>
                  <FormattedMessage
                    {...(principalKind === "team" ? messages.teamLabel : messages.personLabel)}
                  />
                </FieldLabel>
                <Select
                  value={selectedId || null}
                  onValueChange={(value) => {
                    if (value) setSelectedId(value);
                  }}
                  disabled={isSaving || options.length === 0}
                >
                  <SelectTrigger id={principalId} className="border-border bg-muted">
                    <SelectValue placeholder={intl.formatMessage(messages.selectPlaceholder)}>
                      {options.find((option) => option.id === selectedId)?.label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {options.map((option) => (
                      <SelectItem key={option.id} value={option.id} label={option.label}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </>
          )}

          <Field>
            <FieldLabel htmlFor={roleId}>
              <FormattedMessage {...messages.roleLabel} />
            </FieldLabel>
            <Select
              value={role}
              onValueChange={(value) => {
                if (value) setRole(value as ProjectGrantRole);
              }}
              disabled={isSaving}
            >
              <SelectTrigger id={roleId} className="border-border bg-muted">
                <SelectValue>{intl.formatMessage(ROLE_LABELS[role])}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {GRANT_ROLES.map((grantRole) => (
                  <SelectItem
                    key={grantRole}
                    value={grantRole}
                    label={intl.formatMessage(ROLE_LABELS[grantRole])}
                  >
                    {intl.formatMessage(ROLE_LABELS[grantRole])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>
              {intl.formatMessage(ROLE_DESCRIPTIONS[role])} {intl.formatMessage(messages.roleHint)}
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel>
              <FormattedMessage {...messages.languagesLabel} />
            </FieldLabel>
            <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto">
              {targetLocales.map((locale) => (
                <label key={locale} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={locales.includes(locale)}
                    disabled={isSaving}
                    onCheckedChange={(checked) => toggleLocale(locale, checked === true)}
                  />
                  <span className="font-mono">{locale}</span>
                </label>
              ))}
            </div>
            <FieldDescription>
              {locales.length === 0 ? intl.formatMessage(messages.allLanguages) : null}{" "}
              {intl.formatMessage(messages.languagesHint)}
            </FieldDescription>
          </Field>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => onOpenChange(false)}
            >
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button type="submit" disabled={isSaving || (!grant && !selectedId)}>
              {isSaving ? <Spinner /> : null}
              <FormattedMessage {...messages.save} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
