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

import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Grid } from "@/components/ui/layout/grid";
import { CopyIcon, FloppyDiskIcon, TrashIcon } from "@phosphor-icons/react";
import { useEffect, useId, useMemo, useState } from "react";
import { useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Language } from "@/components/ui/language";
import { LockedNote } from "@/components/ui/locked";
import { useAction } from "@/hooks/use-action";
import { failureCode } from "@/packages/reports/showing-figures/report-read";
import {
  RATE_BASES,
  RATE_PRICINGS,
  REPORT_STEPS,
  type RateBasis,
  type RatePricing,
  type ReportStep,
} from "@/packages/reports/measuring-work/report-units";
import { MATCH_BUCKETS, type MatchBucket } from "@/packages/reports/measuring-work/match-bands";

import { manageRatesSheetMessages as messages } from "./manage-rates-sheet.messages";
import {
  bandLabel,
  formatRateAmount,
  stepLabel,
} from "@/packages/reports/showing-figures/report-format";
import { ReportLoadFailed } from "@/packages/reports/showing-figures/report-section";
import { ReportSelect } from "@/packages/reports/showing-figures/report-select";
import type { ReportSettings } from "@/packages/reports/filtering-reports/report-settings";
import type { ReportRead } from "@/packages/reports/showing-figures/report-read";
import type { RateCardDraft, RateCardsReport } from "./rate-card";

type Line = {
  key: string;
  sourceLocale: string;
  targetLocale: string;
  step: ReportStep;
  basis: RateBasis;
  pricing: RatePricing;
  rate: string;
};

type Percentages = Partial<Record<MatchBucket, number>>;

/** Bands a rate card pays a share of; "not matched" is paid as new work. */
const PAID_BANDS = MATCH_BUCKETS.filter((bucket) => bucket !== "unavailable");
const USD = /^\d{1,12}(\.\d{1,8})?$/;
const NEW_CARD = "__new__";

const BASIS_MESSAGES = {
  word: messages.basis_word,
  character: messages.basis_character,
  character_with_spaces: messages.basis_character_with_spaces,
  hour: messages.basis_hour,
} satisfies Record<RateBasis, unknown>;

const PRICING_MESSAGES = {
  memory_match: messages.pricing_memory_match,
  post_edit: messages.pricing_post_edit,
} satisfies Record<RatePricing, unknown>;

const samePercentages = (left: Percentages, right: Percentages) =>
  PAID_BANDS.every((bucket) => (left[bucket] ?? 100) === (right[bucket] ?? 100));

/**
 * The workspace's rate cards. Admins change a card's lines, the unit new lines are charged per
 * and the share each match band is paid; everyone else who sees money can read them.
 */
export function ManageRatesSheet({
  cards,
  settings,
  cardName,
  onCardChange,
  onSave,
  onClose,
}: {
  cards: ReportRead<RateCardsReport>;
  settings: Pick<ReportSettings, "canManage" | "projects">;
  cardName: string | null;
  onCardChange: (name: string) => void;
  /** Saves the card, and is over once the page has the new figures. */
  onSave: (card: RateCardDraft) => Promise<{ name: string }>;
  onClose: () => void;
}) {
  const intl = useIntl();
  // Known before the cards load, so the panel never shows the wrong title while loading.
  const canManage = settings.canManage;
  const [chosen, setChosen] = useState<string | null>(cardName);
  /** A card not saved yet: started blank, or a copy of the lines shown. */
  const [draft, setDraft] = useState<"blank" | "copy" | null>(null);
  const [name, setName] = useState("");
  const [defaultBasis, setDefaultBasis] = useState<RateBasis>("word");
  const [percentages, setPercentages] = useState<Percentages>({});
  const [lines, setLines] = useState<Line[]>([]);
  const [differing, setDiffering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();
  const list = cards.data?.rateCards ?? [];
  const selected = list.find((card) => card.name === chosen) ?? list[0] ?? null;
  const creating = draft !== null || (cards.data !== undefined && list.length === 0);

  const locales = useMemo(() => {
    const sources = new Set(settings.projects.map((project) => project.sourceLocale ?? "en"));
    const targets = new Set(settings.projects.flatMap((project) => project.targetLocales ?? []));
    for (const line of lines) {
      sources.add(line.sourceLocale);
      targets.add(line.targetLocale);
    }
    return { sources: [...sources].sort(), targets: [...targets].sort() };
  }, [settings.projects, lines]);

  // Load the chosen card into the form, unless a new card is being drafted.
  useEffect(() => {
    if (draft || !selected) return;
    setName(selected.name);
    setDefaultBasis(selected.defaultBasis);
    // Hourly lines are paid by the hour, so their band shares do not matter.
    const priced = selected.lines.filter((line) => line.basis !== "hour");
    const first = priced[0]?.percentages ?? {};
    setPercentages(first);
    setDiffering(priced.some((line) => !samePercentages(line.percentages, first)));
    setLines(
      selected.lines.map((line) => ({
        key: line.id,
        sourceLocale: line.sourceLocale,
        targetLocale: line.targetLocale,
        step: line.step,
        basis: line.basis,
        pricing: line.pricing,
        rate: String(Number(line.rate)),
      })),
    );
    setError(null);
  }, [draft, selected]);

  function startCard(kind: "blank" | "copy") {
    setDraft(kind);
    setName("");
    setError(null);
    if (kind === "blank") {
      setDefaultBasis("word");
      setPercentages({});
      setLines([]);
      setDiffering(false);
    }
  }

  function update(key: string, change: Partial<Line>) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...change } : line)),
    );
  }

  const savedMark = useDoneMark();

  const save = useAction({
    run: onSave,
    onDone: (saved) => {
      savedMark.show(intl.formatMessage(doneMarkMessages.saved));
      setDraft(null);
      setChosen(saved.name);
      onCardChange(saved.name);
    },
    onFail: (_card, failure) => {
      const code = failureCode(failure);
      setError(
        code === "rate_card_exists"
          ? intl.formatMessage(messages.nameTaken)
          : code === "duplicate_rate_line"
            ? intl.formatMessage(messages.duplicateLine)
            : failure instanceof Error
              ? failure.message
              : String(failure),
      );
    },
  });

  function submit() {
    setError(null);
    const cardTitle = name.trim();
    if (!cardTitle) return setError(intl.formatMessage(messages.nameRequired));
    if (lines.some((line) => !USD.test(line.rate.trim())))
      return setError(intl.formatMessage(messages.rateInvalid));
    save.start({
      name: cardTitle,
      defaultBasis,
      create: creating,
      lines: lines.map((line) => ({
        sourceLocale: line.sourceLocale,
        targetLocale: line.targetLocale,
        step: line.step,
        basis: line.basis,
        pricing: line.pricing,
        rate: line.rate.trim(),
        percentages,
      })),
    });
  }

  return (
    <Sheet open onOpenChange={(open) => (open || save.isPending ? null : onClose())}>
      <SheetContent size="4xl" scroll="content">
        <SheetHeader>
          <SheetTitle>
            {intl.formatMessage(canManage ? messages.manageTitle : messages.viewTitle)}
          </SheetTitle>
          <SheetDescription>
            {intl.formatMessage(canManage ? messages.manageSubtitle : messages.viewSubtitle)}
          </SheetDescription>
        </SheetHeader>
        <Box paddingX="3u" paddingBottom="3u">
          <Grid columns={1} spacing="3u">
            {canManage ? null : (
              <LockedNote kind="viewOnly">{intl.formatMessage(messages.viewOnly)}</LockedNote>
            )}
            {cards.isError && cards.data && !cards.isRefused ? (
              <ReportLoadFailed kept retry={cards.refetch} />
            ) : null}
            {cards.isPending ? (
              <Skeleton height={64} width="full" />
            ) : !cards.data || (cards.isError && cards.isRefused) ? (
              <ReportLoadFailed error={cards.error} retry={cards.refetch} />
            ) : list.length === 0 && !canManage ? (
              <Text size="small" tone="subtle">
                {intl.formatMessage(messages.noCards)}
              </Text>
            ) : (
              <>
                <Row spacing="1.5u" alignY="end" wrap="wrap" constrainChildren={false} width="auto">
                  {list.length ? (
                    <ReportSelect
                      label={intl.formatMessage(messages.rateCard)}
                      value={draft ? NEW_CARD : (selected?.name ?? "")}
                      options={[
                        ...list.map((card) => ({ value: card.name, label: card.name })),
                        ...(canManage
                          ? [{ value: NEW_CARD, label: intl.formatMessage(messages.newCard) }]
                          : []),
                      ]}
                      onChange={(value) => {
                        if (value === NEW_CARD) return startCard("blank");
                        setDraft(null);
                        setChosen(value);
                        onCardChange(value);
                      }}
                    />
                  ) : null}
                  {canManage && creating ? (
                    <Field width="md">
                      <FieldLabel htmlFor={nameId}>
                        {intl.formatMessage(messages.cardName)}
                      </FieldLabel>
                      <Input
                        id={nameId}
                        value={name}
                        maxLength={100}
                        onChange={(event) => setName(event.target.value)}
                      />
                    </Field>
                  ) : null}
                  {canManage ? (
                    <ReportSelect
                      label={intl.formatMessage(messages.defaultBasis)}
                      value={defaultBasis}
                      options={RATE_BASES.map((basis) => ({
                        value: basis,
                        label: intl.formatMessage(BASIS_MESSAGES[basis]),
                      }))}
                      onChange={(value) => setDefaultBasis(value as RateBasis)}
                    />
                  ) : null}
                </Row>
                <Rows spacing="1u">
                  <Text size="small" weight="medium">
                    {intl.formatMessage(messages.paidAt)}
                  </Text>
                  <Table density="compact" stackBelow="small" rowHover>
                    <TableHeader>
                      <TableRow>
                        {PAID_BANDS.map((bucket) => (
                          <TableHead key={bucket} numeric>
                            {bandLabel(intl, bucket)}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow>
                        {PAID_BANDS.map((bucket) => (
                          <TableCell key={bucket} numeric label={bandLabel(intl, bucket)}>
                            {canManage ? (
                              <Box display="flex" alignX="end">
                                <Input
                                  aria-label={intl.formatMessage(messages.percentLabel, {
                                    band: bandLabel(intl, bucket),
                                  })}
                                  type="number"
                                  min={0}
                                  max={100}
                                  width="4xs"
                                  align="end"
                                  value={percentages[bucket] ?? 100}
                                  onChange={(event) => {
                                    const value = Math.min(
                                      100,
                                      Math.max(0, Math.round(Number(event.target.value) || 0)),
                                    );
                                    setPercentages((current) => ({ ...current, [bucket]: value }));
                                  }}
                                />
                              </Box>
                            ) : (
                              intl.formatNumber((percentages[bucket] ?? 100) / 100, {
                                style: "percent",
                              })
                            )}
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableBody>
                  </Table>
                  {differing ? (
                    <Alert>
                      <AlertDescription>
                        {intl.formatMessage(
                          canManage
                            ? messages.differingPercentages
                            : messages.differingPercentagesReadOnly,
                        )}
                      </AlertDescription>
                    </Alert>
                  ) : null}
                </Rows>
                <Rows spacing="1u">
                  <Text size="small" weight="medium">
                    {intl.formatMessage(messages.rates)}
                  </Text>
                  {lines.length === 0 ? (
                    <Text size="small" tone="subtle">
                      {intl.formatMessage(messages.noLines)}
                    </Text>
                  ) : (
                    <Table density="compact" stackBelow="small" rowHover minWidth="xlarge">
                      <TableHeader>
                        <TableRow>
                          <TableHead width="compact">
                            {intl.formatMessage(messages.sourceColumn)}
                          </TableHead>
                          <TableHead width="compact">
                            {intl.formatMessage(messages.targetColumn)}
                          </TableHead>
                          <TableHead width="compact">
                            {intl.formatMessage(messages.stepColumn)}
                          </TableHead>
                          <TableHead>{intl.formatMessage(messages.basisColumn)}</TableHead>
                          <TableHead>{intl.formatMessage(messages.pricingColumn)}</TableHead>
                          <TableHead numeric>{intl.formatMessage(messages.rateColumn)}</TableHead>
                          {canManage ? (
                            <TableHead>
                              <VisuallyHidden>
                                {intl.formatMessage(messages.actionsColumn)}
                              </VisuallyHidden>
                            </TableHead>
                          ) : null}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {lines.map((line) =>
                          canManage ? (
                            <EditableLine
                              key={line.key}
                              line={line}
                              locales={locales}
                              onChange={(change) => update(line.key, change)}
                              onRemove={() =>
                                setLines((current) =>
                                  current.filter((entry) => entry.key !== line.key),
                                )
                              }
                            />
                          ) : (
                            <TableRow key={line.key}>
                              <TableCell label={intl.formatMessage(messages.sourceColumn)}>
                                <Language locale={line.sourceLocale} show="code" />
                              </TableCell>
                              <TableCell label={intl.formatMessage(messages.targetColumn)}>
                                <Language locale={line.targetLocale} show="code" />
                              </TableCell>
                              <TableCell label={intl.formatMessage(messages.stepColumn)}>
                                {stepLabel(intl, line.step)}
                              </TableCell>
                              <TableCell label={intl.formatMessage(messages.basisColumn)}>
                                {intl.formatMessage(BASIS_MESSAGES[line.basis])}
                              </TableCell>
                              <TableCell label={intl.formatMessage(messages.pricingColumn)}>
                                {intl.formatMessage(PRICING_MESSAGES[line.pricing])}
                              </TableCell>
                              <TableCell label={intl.formatMessage(messages.rateColumn)} numeric>
                                {formatRateAmount(intl, line.rate)}
                              </TableCell>
                            </TableRow>
                          ),
                        )}
                      </TableBody>
                    </Table>
                  )}
                  {canManage ? (
                    <Box>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setLines((current) => [
                            ...current,
                            {
                              key: crypto.randomUUID(),
                              sourceLocale: locales.sources[0] ?? "en",
                              targetLocale: locales.targets[0] ?? "",
                              step: "translation",
                              basis: defaultBasis,
                              pricing: "memory_match",
                              rate: "",
                            },
                          ])
                        }
                      >
                        {intl.formatMessage(messages.addLine)}
                      </Button>
                    </Box>
                  ) : null}
                </Rows>
                {error ? <FieldError data-slot="field-error">{error}</FieldError> : null}
              </>
            )}
          </Grid>
        </Box>
        <SheetFooter layout="row">
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            {intl.formatMessage(messages.cancel)}
          </Button>
          {canManage && !creating && cards.data ? (
            <Button variant="outline" disabled={save.isPending} onClick={() => startCard("copy")}>
              <CopyIcon data-icon="inline-start" />
              {intl.formatMessage(messages.saveAsNew)}
            </Button>
          ) : null}
          {canManage && cards.data ? (
            <Button
              pending={save.isPending}
              done={savedMark.labelAt()}
              pendingLabel={intl.formatMessage(messages.saving)}
              onClick={() => submit()}
            >
              <FloppyDiskIcon data-icon="inline-start" />
              {intl.formatMessage(messages.save)}
            </Button>
          ) : null}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function EditableLine({
  line,
  locales,
  onChange,
  onRemove,
}: {
  line: Line;
  locales: { sources: string[]; targets: string[] };
  onChange: (change: Partial<Line>) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  return (
    <TableRow>
      <TableCell label={intl.formatMessage(messages.sourceColumn)}>
        <ReportSelect
          width="full"
          hideLabel
          label={intl.formatMessage(messages.sourceColumn)}
          value={line.sourceLocale}
          options={locales.sources.map((locale) => ({
            value: locale,
            label: formatLocaleOptionLabel(intl, locale),
            content: <Language locale={locale} />,
          }))}
          onChange={(sourceLocale) => onChange({ sourceLocale })}
        />
      </TableCell>
      <TableCell label={intl.formatMessage(messages.targetColumn)}>
        <ReportSelect
          width="full"
          hideLabel
          label={intl.formatMessage(messages.targetColumn)}
          value={line.targetLocale}
          options={locales.targets.map((locale) => ({
            value: locale,
            label: formatLocaleOptionLabel(intl, locale),
            content: <Language locale={locale} />,
          }))}
          onChange={(targetLocale) => onChange({ targetLocale })}
        />
      </TableCell>
      <TableCell label={intl.formatMessage(messages.stepColumn)}>
        <ReportSelect
          width="full"
          hideLabel
          label={intl.formatMessage(messages.stepColumn)}
          value={line.step}
          options={REPORT_STEPS.map((step) => ({ value: step, label: stepLabel(intl, step) }))}
          onChange={(step) => onChange({ step: step as ReportStep })}
        />
      </TableCell>
      <TableCell label={intl.formatMessage(messages.basisColumn)}>
        <ReportSelect
          width="xs"
          hideLabel
          label={intl.formatMessage(messages.basisColumn)}
          value={line.basis}
          options={RATE_BASES.map((basis) => ({
            value: basis,
            label: intl.formatMessage(BASIS_MESSAGES[basis]),
          }))}
          onChange={(basis) => onChange({ basis: basis as RateBasis })}
        />
      </TableCell>
      <TableCell label={intl.formatMessage(messages.pricingColumn)}>
        <ReportSelect
          width="xs"
          hideLabel
          label={intl.formatMessage(messages.pricingColumn)}
          value={line.pricing}
          options={RATE_PRICINGS.map((pricing) => ({
            value: pricing,
            label: intl.formatMessage(PRICING_MESSAGES[pricing]),
          }))}
          onChange={(pricing) => onChange({ pricing: pricing as RatePricing })}
        />
      </TableCell>
      <TableCell label={intl.formatMessage(messages.rateColumn)} align="end">
        <Box display="flex" alignX="end">
          <Input
            aria-label={intl.formatMessage(messages.rateColumn)}
            inputMode="decimal"
            width="3xs"
            align="end"
            value={line.rate}
            onChange={(event) => onChange({ rate: event.target.value })}
          />
        </Box>
      </TableCell>
      <TableCell>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={intl.formatMessage(messages.removeLine, {
            source: line.sourceLocale,
            target: line.targetLocale,
            step: stepLabel(intl, line.step),
          })}
          onClick={onRemove}
        >
          <TrashIcon />
        </Button>
      </TableCell>
    </TableRow>
  );
}
