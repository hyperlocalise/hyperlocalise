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
import type { ProjectScreenshotUploadRow } from "@/packages/screenshots/describing-screenshots/screenshot";
import type { ProjectScreenshot } from "@/packages/screenshots/describing-screenshots/screenshot";

function placeholderImage(label: string, color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${color}"/><text x="400" y="300" font-family="sans-serif" font-size="48" text-anchor="middle" fill="#fff">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function screenshot(overrides: Partial<ProjectScreenshot> & { id: string }): ProjectScreenshot {
  return {
    name: null,
    filename: "screen.png",
    imageUrl: placeholderImage("Screen", "#64748b"),
    width: 800,
    height: 600,
    source: "upload",
    figmaUrl: null,
    branchName: null,
    manualBindingsCount: 0,
    autoBindingsCount: 0,
    activeMatchProcess: null,
    createdBy: { id: "user-1", name: "Ada Lovelace" },
    createdAt: "2026-12-01T09:30:00Z",
    updatedAt: "2026-12-01T09:30:00Z",
    ...overrides,
  };
}

export const projectScreenshotsFixture: ProjectScreenshot[] = [
  screenshot({
    id: "shot-checkout",
    name: "Checkout",
    filename: "checkout.png",
    imageUrl: placeholderImage("Checkout", "#2563eb"),
    manualBindingsCount: 12,
    autoBindingsCount: 4,
  }),
  screenshot({
    id: "shot-settings",
    name: "Account settings",
    filename: "settings.png",
    imageUrl: placeholderImage("Settings", "#16a34a"),
    source: "figma",
    figmaUrl: "https://www.figma.com/design/example?node-id=1-2",
    manualBindingsCount: 3,
    createdBy: null,
    createdAt: "2026-11-28T14:00:00Z",
  }),
  screenshot({
    id: "shot-onboarding",
    name: "Onboarding step 1",
    filename: "onboarding-1.png",
    imageUrl: placeholderImage("Onboarding", "#9333ea"),
    source: "api",
    branchName: "feature/onboarding",
    activeMatchProcess: { id: "process-1", status: "in_progress" },
    createdAt: "2026-11-20T08:00:00Z",
  }),
  screenshot({
    id: "shot-empty",
    name: null,
    filename: "capture-2026-11-18.png",
    imageUrl: placeholderImage("Capture", "#ea580c"),
    source: "capture",
    createdAt: "2026-11-18T08:00:00Z",
  }),
];

export const projectScreenshotFilesFixture = ["locales/en/app.json", "locales/en/checkout.json"];

export const projectScreenshotUploadsFixture: ProjectScreenshotUploadRow[] = [
  { id: "upload-a", name: "home.png", size: 1_800_000, status: "done" },
  { id: "upload-b", name: "cart.png", size: 4_200_000, sent: 2_600_000, status: "uploading" },
  { id: "upload-c", name: "profile.png", size: 950_000, status: "queued" },
  { id: "upload-d", name: "notes.pdf", size: 320_000, status: "failed", failure: "invalid_type" },
];
