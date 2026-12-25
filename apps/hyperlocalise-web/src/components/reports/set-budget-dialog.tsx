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

import { useEffect, useRef, useState } from "react";
import {
  CurrencyDollarIcon,
  FloppyDiskIcon,
  ProhibitIcon,
  ReceiptIcon,
} from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { ProjectsIcon } from "@/components/ui/app-icons";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { resolveProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";

import { budgetsTabMessages as messages } from "./budgets-tab.messages";
import { ReportLoadFailed } from "./report-section";
import { isRefusedRead, useBudgets, useSetBudget, type ReportSettings } from "./reports-queries";

const USD = /^\d{1,12}(\.\d{1,8})?$/;
const NONE = "__none__";

/** Sets one project's all-time budget and the rate card that prices its unfinished work. */
export function SetBudgetDialog({
  organizationSlug,
  settings,
  projectId: chosenProjectId,
  onSaved,
  onClose,
}: {
  organizationSlug: string;
  settings: ReportSettings;
  projectId: string | null;
  /** Called once the page has the new budget. */
  onSaved: (projectId: string) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const setBudget = useSetBudget(organizationSlug);
  // Every project's budget, whatever the page is filtered to, so choosing a project here shows
  // what it has and saving never clears its rate card by mistake.
  const budgets = useBudgets(organizationSlug, null);
  const existing = (id: string) => budgets.data?.find((row) => row.projectId === id);
  const [projectId, setProjectId] = useState(chosenProjectId ?? "");
  const [amount, setAmount] = useState("");
  const [rateCard, setRateCard] = useState(NONE);
  const [errors, setErrors] = useState<{ project?: string; amount?: string }>({});
  const saveFailure = useFailureNotice();

  function chooseProject(id: string) {
    setErrors({});
    setProjectId(id);
    const current = existing(id);
    setAmount(current ? String(Number(current.budgetUsd)) : "");
    setRateCard(current?.rateCardName ?? NONE);
  }

  // Fill in the chosen project's budget once the budgets are up to date, so a reload still
  // running or failed after a save cannot put the old amount and rate card back. After that
  // fill, a later refetch may fail: keep the form usable and say the figures may be old.
  const upToDate = budgets.isSuccess && !budgets.isFetching;
  const filled = useRef(false);
  useEffect(() => {
    if (!upToDate || filled.current) return;
    filled.current = true;
    if (chosenProjectId) chooseProject(chosenProjectId);
    // Only when the budgets first arrive; later choices are the person's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upToDate]);
  const ready = upToDate || filled.current;
  const kept = Boolean(budgets.data) && budgets.isError && !isRefusedRead(budgets.error);

  const project = settings.projects.find(({ id }) => id === projectId);
  const projectIcon = (id: string) => (
    <ProjectIconTile icon={resolveProjectIcon(null, id)} size="2xs" />
  );

  async function save() {
    saveFailure.clear();
    const wrong = {
      project: projectId ? undefined : intl.formatMessage(messages.projectRequired),
      amount: USD.test(amount.trim()) ? undefined : intl.formatMessage(messages.amountInvalid),
    };
    setErrors(wrong);
    if (wrong.project || wrong.amount) return;
    try {
      await setBudget.mutateAsync({
        projectId,
        budget: amount.trim(),
        rateCardName: rateCard === NONE ? null : rateCard,
      });
      onSaved(projectId);
      onClose();
    } catch (cause) {
      saveFailure.show(intl.formatMessage(messages.saveFailed), cause);
    }
  }

  const disabled = !ready || setBudget.isPending;
  const projectLabel = intl.formatMessage(messages.project);
  const amountLabel = intl.formatMessage(messages.amount);
  const rateCardLabel = intl.formatMessage(messages.rateCard);

  return (
    <FormDialog
      open
      onOpenChange={(open) => (open || setBudget.isPending ? null : onClose())}
      title={intl.formatMessage(messages.dialogTitle)}
      description={intl.formatMessage(messages.dialogDescription)}
      submitLabel={intl.formatMessage(messages.save)}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitDisabled={!ready}
      pending={setBudget.isPending}
      failure={
        budgets.isError ? (
          <ReportLoadFailed error={budgets.error} kept={kept} retry={budgets.refetch} />
        ) : (
          saveFailure.notice
        )
      }
      onSubmit={() => void save()}
    >
      <Box>
        <OptionRow label={projectLabel} error={errors.project}>
          <PropertyMenu
            showCaret
            name={projectLabel}
            icon={project ? projectIcon(project.id) : <ProjectsIcon />}
            empty={!project}
            value={project?.name ?? intl.formatMessage(messages.chooseProject)}
            searchPlaceholder={intl.formatMessage(messages.searchProjects)}
            disabled={disabled}
            groups={[
              {
                id: "projects",
                options: settings.projects.map(({ id, name }) => ({
                  value: id,
                  label: name,
                  icon: projectIcon(id),
                  checked: id === projectId,
                  onSelect: () => chooseProject(id),
                })),
              },
            ]}
          />
        </OptionRow>
        <OptionRow
          label={amountLabel}
          error={errors.amount}
          help={intl.formatMessage(messages.amountHelp)}
        >
          <OptionInput
            label={amountLabel}
            icon={<CurrencyDollarIcon />}
            inputMode="decimal"
            value={amount}
            invalid={Boolean(errors.amount)}
            disabled={disabled}
            onValueChange={setAmount}
          />
        </OptionRow>
        <OptionRow label={rateCardLabel} help={intl.formatMessage(messages.rateCardHelp)}>
          <OptionSelect
            label={rateCardLabel}
            value={rateCard}
            disabled={disabled}
            onValueChange={setRateCard}
            options={[
              {
                value: NONE,
                label: intl.formatMessage(messages.noRateCard),
                icon: <ProhibitIcon aria-hidden className="size-4 text-muted-foreground" />,
              },
              ...settings.rateCardNames.map((name) => ({
                value: name,
                label: name,
                icon: <ReceiptIcon aria-hidden className="size-4 text-primary" />,
              })),
            ]}
          />
        </OptionRow>
      </Box>
    </FormDialog>
  );
}
