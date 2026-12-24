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
import { useState } from "react";
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { taskAudienceDialogMessages as messages } from "./task-audience-dialog.messages";

export type TaskAudienceMode = "direct" | "claim" | "auto";
export type TaskAutoStrategy = "least_busy" | "round_robin" | "first";
type Role = "admin" | "localization_manager" | "developer" | "reviewer" | "translator";

export type TaskAudienceRow = {
  key: string;
  kind: "user" | "team";
  id: string;
  roles: Role[];
};

const ROLES: { value: Role; label: MessageDescriptor }[] = [
  { value: "admin", label: messages.roleAdmin },
  { value: "localization_manager", label: messages.roleLocalizationManager },
  { value: "developer", label: messages.roleDeveloper },
  { value: "reviewer", label: messages.roleReviewer },
  { value: "translator", label: messages.roleTranslator },
];

const STRATEGIES: { value: TaskAutoStrategy; label: MessageDescriptor }[] = [
  { value: "least_busy", label: messages.strategyLeastBusy },
  { value: "round_robin", label: messages.strategyRoundRobin },
  { value: "first", label: messages.strategyFirst },
];

function isRole(value: string): value is Role {
  return ROLES.some((role) => role.value === value);
}

/**
 * A manager changes who a task is for: one person, the first of some people and teams to claim
 * it, or one of them picked automatically (docs/adr/2026-12-05-task-audiences-design.md).
 */
export function TaskAudienceDialog({
  open,
  onOpenChange,
  organizationSlug,
  jobId,
  initial,
  queryKey,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  jobId: string;
  initial: {
    mode: TaskAudienceMode;
    strategy?: TaskAutoStrategy | null;
    claimWithinHours?: number | null;
    audience: Array<{ kind: "user" | "team"; id: string; roles: string[] | null }>;
  };
  queryKey: readonly unknown[];
  /** Runs once the page has the new audience. */
  onSaved: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient, loading: tokenLoading } = useGoSvcClient();
  const [mode, setMode] = useState<TaskAudienceMode>(initial.mode);
  const [strategy, setStrategy] = useState<TaskAutoStrategy>(initial.strategy ?? "least_busy");
  const [claimWithin, setClaimWithin] = useState(
    initial.claimWithinHours ? String(initial.claimWithinHours) : "",
  );
  const [rows, setRows] = useState<TaskAudienceRow[]>(() =>
    initial.audience.map((entry) => ({
      key: crypto.randomUUID(),
      kind: entry.kind,
      id: entry.id,
      roles: (entry.roles ?? []).filter(isRole),
    })),
  );

  const optionsQuery = useQuery({
    queryKey: ["task-audience-options", organizationSlug] as const,
    enabled: open && !tokenLoading,
    queryFn: async () => {
      const [members, teams] = await Promise.all([
        goSvcClient.member.list(organizationSlug),
        goSvcClient.team.list(organizationSlug),
      ]);
      return {
        people: members.members
          .filter((member) => member.status === "active")
          .map((member) => ({ id: member.userId, label: member.displayName || member.email })),
        teams: teams.teams.map((team) => ({ id: team.id, label: team.name })),
      };
    },
  });
  const people = optionsQuery.data?.people ?? [];
  const teams = optionsQuery.data?.teams ?? [];

  const save = useMutation({
    mutationFn: async () => {
      const hours = Number.parseInt(claimWithin, 10);
      try {
        await goSvcClient.job.setAudience(organizationSlug, jobId, {
          mode,
          ...(mode === "auto" ? { strategy } : {}),
          assignees:
            mode === "direct"
              ? []
              : rows
                  .filter((row) => row.id)
                  .map((row) =>
                    row.kind === "user"
                      ? { kind: "user" as const, userId: row.id, roles: row.roles }
                      : { kind: "team" as const, teamId: row.id, roles: row.roles },
                  ),
          claimWithinHours: mode !== "direct" && Number.isFinite(hours) && hours > 0 ? hours : null,
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async () => {
      onOpenChange(false);
      await queryClient.invalidateQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      onSaved();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : intl.formatMessage(messages.saveFailed));
    },
  });

  const update = (key: string, patch: Partial<TaskAudienceRow>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const canSave = mode === "direct" || rows.some((row) => row.id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSave) save.mutate();
          }}
        >
          <Box display="grid" spacing="1u">
            <Label htmlFor="task-audience-mode">
              <FormattedMessage {...messages.modeLabel} />
            </Label>
            <Select
              value={mode}
              items={[
                { value: "direct", label: intl.formatMessage(messages.modeDirect) },
                { value: "claim", label: intl.formatMessage(messages.modeClaim) },
                { value: "auto", label: intl.formatMessage(messages.modeAuto) },
              ]}
              onValueChange={(value) => {
                if (value === "direct" || value === "claim" || value === "auto") setMode(value);
              }}
            >
              <SelectTrigger id="task-audience-mode" width="full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="direct">{intl.formatMessage(messages.modeDirect)}</SelectItem>
                <SelectItem value="claim">{intl.formatMessage(messages.modeClaim)}</SelectItem>
                <SelectItem value="auto">{intl.formatMessage(messages.modeAuto)}</SelectItem>
              </SelectContent>
            </Select>
            {mode === "direct" ? (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.modeDirectHint} />
              </Text>
            ) : null}
          </Box>

          {mode === "auto" ? (
            <Box display="grid" spacing="1u">
              <Label htmlFor="task-audience-strategy">
                <FormattedMessage {...messages.strategyLabel} />
              </Label>
              <Select
                value={strategy}
                items={STRATEGIES.map((choice) => ({
                  value: choice.value,
                  label: intl.formatMessage(choice.label),
                }))}
                onValueChange={(value) => {
                  const choice = STRATEGIES.find((entry) => entry.value === value);
                  if (choice) setStrategy(choice.value);
                }}
              >
                <SelectTrigger id="task-audience-strategy" width="full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STRATEGIES.map((choice) => (
                    <SelectItem key={choice.value} value={choice.value}>
                      {intl.formatMessage(choice.label)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Box>
          ) : null}

          {mode !== "direct" ? (
            <Box display="grid" spacing="1u">
              <Label>
                <FormattedMessage {...messages.assigneesLabel} />
              </Label>
              {rows.map((row, index) => {
                const options = row.kind === "user" ? people : teams;
                const known = options.some((option) => option.id === row.id);
                return (
                  <Box
                    key={row.key}
                    display="grid"
                    spacing="1u"
                    borderRadius="standard"
                    border="standard"
                    padding="1u"
                  >
                    <Row spacing="1u" alignY="center" width="auto">
                      <Select
                        value={row.kind}
                        items={[
                          { value: "user", label: intl.formatMessage(messages.person) },
                          { value: "team", label: intl.formatMessage(messages.team) },
                        ]}
                        onValueChange={(kind) => {
                          if (kind === "user" || kind === "team") update(row.key, { kind, id: "" });
                        }}
                      >
                        <SelectTrigger
                          width="2xs"
                          aria-label={intl.formatMessage(messages.kindLabel, { index: index + 1 })}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="user">
                            {intl.formatMessage(messages.person)}
                          </SelectItem>
                          <SelectItem value="team">{intl.formatMessage(messages.team)}</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select
                        value={row.id || null}
                        items={[
                          ...options.map((option) => ({ value: option.id, label: option.label })),
                          // Someone who has since left stays visible until they are removed.
                          ...(row.id && !known ? [{ value: row.id, label: row.id }] : []),
                        ]}
                        onValueChange={(id) => {
                          if (id) update(row.key, { id });
                        }}
                      >
                        <SelectTrigger
                          width="fill"
                          aria-label={intl.formatMessage(
                            row.kind === "user" ? messages.choosePerson : messages.chooseTeam,
                          )}
                        >
                          <SelectValue
                            placeholder={intl.formatMessage(
                              row.kind === "user" ? messages.choosePerson : messages.chooseTeam,
                            )}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {options.map((option) => (
                            <SelectItem key={option.id} value={option.id}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={intl.formatMessage(messages.removeRow, { index: index + 1 })}
                        onClick={() =>
                          setRows((current) => current.filter((entry) => entry.key !== row.key))
                        }
                      >
                        <TrashIcon className="size-4" />
                      </Button>
                    </Row>
                    <fieldset className="flex flex-wrap gap-x-3 gap-y-1">
                      <legend className="sr-only">
                        <FormattedMessage {...messages.rolesLabel} />
                      </legend>
                      {ROLES.map((role) => {
                        const id = `task-audience-role-${row.key}-${role.value}`;
                        return (
                          <Row key={role.value} spacing="1u" alignY="center" width="auto">
                            <Checkbox
                              id={id}
                              checked={row.roles.includes(role.value)}
                              onCheckedChange={(checked) =>
                                update(row.key, {
                                  roles:
                                    checked === true
                                      ? [...row.roles, role.value]
                                      : row.roles.filter((value) => value !== role.value),
                                })
                              }
                            />
                            <Label htmlFor={id} size="xsmall" weight="regular">
                              {intl.formatMessage(role.label)}
                            </Label>
                          </Row>
                        );
                      })}
                    </fieldset>
                  </Box>
                );
              })}
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.rolesHint} />
              </Text>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={rows.length >= 50}
                onClick={() =>
                  setRows((current) => [
                    ...current,
                    { key: crypto.randomUUID(), kind: "team", id: "", roles: [] },
                  ])
                }
              >
                <PlusIcon className="size-4" />
                <FormattedMessage {...messages.addRow} />
              </Button>
              <Box display="grid" spacing="1u">
                <Label htmlFor="task-audience-claim-within">
                  <FormattedMessage {...messages.claimWithinLabel} />
                </Label>
                <Input
                  id="task-audience-claim-within"
                  type="number"
                  min={1}
                  max={24 * 30}
                  value={claimWithin}
                  onChange={(event) => setClaimWithin(event.target.value)}
                />
              </Box>
            </Box>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button type="submit" disabled={!canSave || save.isPending}>
              <FormattedMessage {...messages.save} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
