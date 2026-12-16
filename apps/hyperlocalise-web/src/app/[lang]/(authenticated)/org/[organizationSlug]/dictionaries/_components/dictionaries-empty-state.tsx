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
import {
  BookOpenTextIcon,
  PlusIcon,
  SealCheckIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, FormattedNumber } from "react-intl";

import { Button } from "@/components/ui/button";

import { dictionariesEmptyStateMessages as messages } from "./dictionaries-empty-state.messages";
import { dictionariesPageViewMessages } from "./dictionaries-page-view.messages";

const SETUP_STEPS = [
  { title: messages.nameTitle, description: messages.nameDescription },
  { title: messages.wordsTitle, description: messages.wordsDescription },
  { title: messages.projectsTitle, description: messages.projectsDescription },
];

function SpellcheckExample() {
  return (
    <div className="grid min-w-0 gap-2.5 rounded-xl border border-white/25 bg-white/15 p-3 sm:p-4">
      <div className="grid gap-1 rounded-lg bg-background px-3 py-2.5 text-foreground">
        <p className="text-xs font-medium text-muted-foreground">
          <FormattedMessage {...messages.before} />
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm font-medium">
          <span>
            <FormattedMessage
              {...messages.example}
              values={{
                word: (text) => (
                  <strong className="underline decoration-destructive decoration-wavy underline-offset-4">
                    {text}
                  </strong>
                ),
              }}
            />
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-destructive">
            <WarningCircleIcon aria-hidden />
            <FormattedMessage {...messages.flagged} />
          </span>
        </div>
      </div>
      <div className="grid gap-1 rounded-lg bg-background px-3 py-2.5 text-foreground">
        <p className="text-xs font-medium text-muted-foreground">
          <FormattedMessage {...messages.after} />
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm font-medium">
          <span>
            <FormattedMessage
              {...messages.example}
              values={{ word: (text) => <strong>{text}</strong> }}
            />
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
            <SealCheckIcon aria-hidden />
            <FormattedMessage {...messages.accepted} />
          </span>
        </div>
      </div>
    </div>
  );
}

export function DictionariesEmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <section className="grid gap-7">
      <div className="grid items-center gap-7 rounded-2xl bg-primary-solid p-6 text-white sm:p-9 xl:grid-cols-[minmax(0,1fr)_minmax(0,23rem)]">
        <div className="flex min-w-0 flex-col items-start gap-4">
          <BookOpenTextIcon aria-hidden className="size-7" />
          <h2 className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
            <FormattedMessage {...messages.title} />
          </h2>
          <p className="max-w-lg text-base leading-6 text-white/90">
            <FormattedMessage {...messages.description} />
          </p>
          <Button type="button" variant="secondary" size="lg" onClick={onCreate}>
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...dictionariesPageViewMessages.createDictionary} />
          </Button>
        </div>
        <SpellcheckExample />
      </div>

      <div className="grid gap-3">
        <h3 className="text-xl font-semibold tracking-tight">
          <FormattedMessage {...messages.setupTitle} />
        </h3>
        <ol className="grid divide-y divide-border rounded-xl border border-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {SETUP_STEPS.map((step, index) => (
            <li key={step.title.id} className="grid content-start gap-2 p-5">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
                >
                  <FormattedNumber value={index + 1} />
                </span>
                <h4 className="font-semibold">
                  <FormattedMessage {...step.title} />
                </h4>
              </div>
              <p className="text-sm leading-5 text-muted-foreground">
                <FormattedMessage {...step.description} />
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
