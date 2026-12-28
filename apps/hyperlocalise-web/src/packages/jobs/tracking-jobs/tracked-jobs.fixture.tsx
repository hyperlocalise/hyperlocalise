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
import type { PersonChoice } from "@/packages/workspace/choosing-people/person-choice";
import { FolderIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import type { JobMenuEditing } from "./job-row-menu";
import { isClosedJobStatus } from "./job-status";
import type { JobLinkRenderer, TrackedJob } from "./tracked-job";

/** The time in the stories. */
export const storyNow = Date.parse("2026-06-15T12:00:00.000Z");

function trackedJob(job: Partial<TrackedJob> & Pick<TrackedJob, "id" | "name">): TrackedJob {
  return {
    kind: "translation · file",
    taskId: job.id,
    status: "queued",
    statusLabel: "Queued",
    projectName: "Website",
    source: { name: "Hyperlocalise", mark: <FolderIcon />, label: "Hyperlocalise" },
    locales: ["de-DE", "ja-JP"],
    dueDate: null,
    updatedAt: "2026-06-15T09:30:00.000Z",
    completedAt: null,
    assigneeNames: [],
    isAgent: false,
    failureReason: null,
    unfinishedLocales: null,
    numbers: {
      words: 1240,
      strings: 180,
      translatedStrings: 81,
      approvedStrings: 36,
      openComments: 0,
    },
    detailHref: `#${job.id}`,
    editorHref: null,
    ...job,
  };
}

export const trackedJobs: TrackedJob[] = [
  trackedJob({
    id: "job-101",
    name: "Pricing page",
    status: "waiting_for_review",
    statusLabel: "Waiting for review",
    urgent: true,
    dueDate: "2026-06-16T09:00:00.000Z",
    assigneeNames: ["Mina Chen", "Otto Berg", "Lena Ruiz"],
    editorHref: "#job-101-editor",
    numbers: {
      words: 860,
      strings: 124,
      translatedStrings: 124,
      approvedStrings: 70,
      openComments: 3,
    },
  }),
  trackedJob({
    id: "job-102",
    name: "Release notes for the summer update, with every change to the mobile app",
    status: "running",
    statusLabel: "Running",
    isAgent: true,
    locales: ["de-DE", "ja-JP", "fr-FR", "pt-BR", "ar"],
  }),
  trackedJob({
    id: "job-103",
    name: "Help center articles",
    status: "failed",
    statusLabel: "Failed",
    isAgent: true,
    failureReason: "The model took too long to answer",
    unfinishedLocales: "Unfinished: Japanese (Japan)",
    updatedAt: "2026-06-14T15:00:00.000Z",
  }),
  trackedJob({
    id: "job-104",
    name: "Onboarding emails",
    status: "succeeded",
    statusLabel: "Succeeded",
    assigneeNames: ["Otto Berg"],
    updatedAt: "2026-06-10T15:00:00.000Z",
    completedAt: "2026-06-10T15:00:00.000Z",
    editorHref: "#job-104-editor",
    numbers: {
      words: 412,
      strings: 60,
      translatedStrings: 60,
      approvedStrings: 60,
      openComments: 0,
    },
  }),
  trackedJob({
    id: "job-105",
    name: "Legal terms",
    urgentFileCount: 2,
    dueDate: "2026-06-12T09:00:00.000Z",
    updatedAt: "2026-05-02T15:00:00.000Z",
    numbers: null,
  }),
];

const TWELVE_LOCALES = [
  "zh-Hant-TW",
  "pt-BR",
  "es-419",
  "ar",
  "ca",
  "zh-Hans-CN",
  "sr-Latn-RS",
  "fil-PH",
  "de-CH",
  "vi-VN",
  "th-TH",
  "he-IL",
];

/** Names, languages and counts that real workspaces have, at their worst. For stories. */
export const worstCaseJobs: TrackedJob[] = [
  trackedJob({
    id: "job-201",
    name: "Q3-launch_homepage-hero-banner_final_v12_approved-by-legal_2026-06-15T09-30.xliff",
    taskId: "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f",
    status: "waiting_for_review",
    statusLabel: "Waiting for review",
    urgent: true,
    projectName: "Northwind Industries customer onboarding and lifecycle emails",
    source: {
      name: "Smartling",
      mark: <FolderIcon />,
      label: "Smartling",
    },
    locales: TWELVE_LOCALES,
    dueDate: "2025-12-31T23:30:00-08:00",
    assigneeNames: [
      "Aleksandra Wiśniewska-Kowalczyk",
      "Jo",
      "🦊 Fox",
      "نور الهدى عبد الرحمن",
      "Đặng Thị Ngọc Hân",
    ],
    editorHref: "#job-201-editor",
    numbers: {
      words: 12_845_902,
      strings: 48_000_000,
      translatedStrings: 47_999_999,
      approvedStrings: 1,
      openComments: 128_431,
    },
  }),
  trackedJob({
    id: "job-202",
    name: "J",
    kind: "review",
    taskId: "1",
    urgentFileCount: 1284,
    projectName: null,
    locales: ["ja"],
    assigneeNames: ["J"],
    editorHref: "#job-202-editor",
    numbers: "loading",
  }),
  trackedJob({
    id: "job-203",
    name: "إعدادات الإشعارات والخصوصية للتطبيق على الهاتف المحمول، الإصدار ٤.٢",
    status: "failed",
    statusLabel: "Failed",
    projectName: "متجر",
    failureReason:
      "The provider answered 429 Too Many Requests for https://example.com/v1/projects/q3-launch/strings?locale=zh-Hant-TW&page=48",
    unfinishedLocales: "Unfinished: Chinese (Traditional, Taiwan), Portuguese (Brazil)",
    locales: ["zh-Hant-TW", "sr-Latn-RS"],
    numbers: "failed",
  }),
  trackedJob({
    id: "job-204",
    name: "Benachrichtigungseinstellungen",
    status: "archived_by_provider",
    statusLabel: null,
    locales: [],
    updatedAt: "",
  }),
  trackedJob({
    id: "job-205",
    name: "<b>Terms</b> &amp; conditions **2026**",
    isAgent: true,
    locales: ["es-419", "en-001", "ca"],
    updatedAt: "2023-01-02T15:00:00.000Z",
  }),
];

/** As many jobs as "Load more" can reach in a busy workspace. */
export const manyJobs: TrackedJob[] = Array.from({ length: 1000 }, (_, index) => ({
  ...trackedJobs[index % trackedJobs.length]!,
  id: `job-${index + 1000}`,
  locales: TWELVE_LOCALES.slice(0, (index % 12) + 1),
}));

/** Plain links, where the app has its own router's. */
export const renderStoryJobLink: JobLinkRenderer = ({
  href,
  kind,
  children,
  className,
  ariaLabel,
}) => {
  if (kind === "card") {
    return (
      <a href={href} className={className} aria-label={ariaLabel}>
        {children}
      </a>
    );
  }
  if (kind === "menu") return <a href={href} />;
  if (kind === "title") {
    return (
      <Button
        render={<a href={href} />}
        variant="ghost"
        align="start"
        width="shrink"
        height="line"
        flushStart
      >
        {children}
      </Button>
    );
  }
  if (kind === "card-content-editor") {
    return (
      <Button render={<a href={href} aria-label={ariaLabel} />} size="icon-compact" height="line">
        <FolderIcon />
        <VisuallyHidden>{children}</VisuallyHidden>
      </Button>
    );
  }
  return (
    <Button
      render={<a href={href} />}
      variant="outline"
      size={kind === "row-content-editor" ? "xs" : "sm"}
      width="content"
    >
      {children}
    </Button>
  );
};

export const storyPeople: PersonChoice[] = [
  {
    id: "user_mina",
    name: "Mina Chen",
    email: "mina@acme.test",
    languages: ["fr-FR"],
    workload: { openJobs: 6, dueSoonJobs: 2, overdueJobs: 1 },
  },
  {
    id: "user_otto",
    name: "Otto Berg",
    email: "otto@acme.test",
    languages: ["de-DE", "nl-NL"],
    workload: { openJobs: 2, dueSoonJobs: 0, overdueJobs: 0 },
  },
  {
    id: "user_lena",
    name: "Lena Ruiz",
    email: "lena@acme.test",
    languages: ["es-ES"],
    workload: { openJobs: 0, dueSoonJobs: 0, overdueJobs: 0 },
  },
  {
    id: "user_tomas",
    name: "Tomás Almeida",
    email: "tomas@acme.test",
    languages: ["pt-BR"],
    workload: { openJobs: 4, dueSoonJobs: 1, overdueJobs: 0 },
  },
];

const WORST_CASE_NAMES = [
  "Aleksandra Wiśniewska-Kowalczyk",
  "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
  "J",
  "نور الهدى عبد الرحمن",
  "Đặng Thị Ngọc Hân",
  "王秀英",
  "🦊 Fox",
  "Christopher Alexander Montgomery III",
];

/** A workspace of 64 people, some with the names that break a layout. */
export const worstCasePeople = Array.from({ length: 64 }, (_, index) => {
  const name = WORST_CASE_NAMES[index] ?? `Translator ${index + 1}`;
  return { id: `user_${index + 1}`, name, email: `person-${index + 1}@example.com` };
});

/** What the menu of a job can change, for `editing`. */
export function storyJobEditing(
  jobs: readonly TrackedJob[],
  {
    selectedIds = [],
    ...handlers
  }: Partial<JobMenuEditing> & { selectedIds?: readonly string[] } = {},
) {
  return (jobId: string): JobMenuEditing => {
    const ids = selectedIds.includes(jobId) ? selectedIds : [jobId];
    return {
      targets: jobs
        .filter((job) => ids.includes(job.id))
        .map((job) => ({
          id: job.id,
          assignee: job.isAgent
            ? "agent"
            : job.assigneeNames[0]
              ? {
                  id: storyPeople.find(({ name }) => name === job.assigneeNames[0])?.id ?? null,
                  name: job.assigneeNames[0],
                }
              : null,
          locales: job.locales,
          dueAt: job.dueDate,
          urgent: job.urgent ?? false,
          cancellable: !isClosedJobStatus(job.status),
          deletable: job.status !== "running",
          dismissable: job.status === "failed",
        })),
      people: { list: storyPeople, isLoading: false },
      disabled: false,
      onOpen: () => {},
      onAction: () => {},
      onPickDueDate: () => {},
      onConfirm: () => {},
      ...handlers,
    };
  };
}
