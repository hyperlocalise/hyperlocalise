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
import { describe, expect, it } from "vite-plus/test";

import { TrailStore } from "./trail-store";

const MY_JOBS = "/en/org/acme/my-jobs";
const JOBS = "/en/org/acme/projects/web/jobs";
const JOB = `${JOBS}/job_1`;
const EDITOR = `${JOB}/strings`;

function trailOf(...pages: string[]) {
  const trail = new TrailStore();
  for (const page of pages) open(trail, page);
  return trail;
}

function open(trail: TrailStore, page: string, isHistoryMove = false) {
  const [pathname, search = ""] = page.split("?");
  return trail.arrive(pathname!, search, isHistoryMove);
}

describe("TrailStore", () => {
  it("knows the page that led here when the path does not hold it", () => {
    const trail = trailOf(MY_JOBS);
    trail.setName("My Jobs");
    open(trail, JOB);
    expect(trail.origin).toEqual({ href: MY_JOBS, name: "My Jobs" });
  });

  it.each([
    ["the first page of a visit", [JOB]],
    ["a page above this one", [JOBS, JOB]],
    ["a page of the navigation", [MY_JOBS, JOBS]],
    ["project settings", [MY_JOBS, "/en/org/acme/projects/web/settings/languages"]],
    ["another workspace", ["/en/org/beta/my-jobs", JOB]],
  ])("has no way back for %s", (_, pages) => {
    expect(trailOf(...pages).origin).toBeNull();
  });

  it("still knows it after a visit to a page below", () => {
    const trail = trailOf(MY_JOBS, JOB, EDITOR);
    expect(trail.origin).toBeNull();
    trail.goBackTo(JOB);
    open(trail, JOB);
    expect(trail.origin?.href).toBe(MY_JOBS);
  });

  it("forgets it when the page is opened again another way", () => {
    const trail = trailOf(MY_JOBS, JOB, JOBS, JOB);
    expect(trail.origin).toBeNull();
  });

  it("keeps it from one job to the next", () => {
    expect(trailOf(MY_JOBS, JOB, `${JOBS}/job_2`).origin?.href).toBe(MY_JOBS);
  });

  it("does not turn the way back into a circle", () => {
    const query = "/en/org/acme/issues/query_1";
    const trail = trailOf("/en/org/acme/inbox", query, JOB);
    trail.goBackTo(query);
    open(trail, query);
    expect(trail.origin?.href).toBe("/en/org/acme/inbox");
  });

  it("gives links the filters a page was left with, in any language", () => {
    const trail = trailOf(JOBS);
    open(trail, `${JOBS}?status=open`);
    open(trail, JOB);
    expect(trail.hrefAsLeft("/org/acme/projects/web/jobs")).toBe(
      "/org/acme/projects/web/jobs?status=open",
    );
    expect(trail.hrefAsLeft("/org/acme/projects/web/jobs?status=done")).toBe(
      "/org/acme/projects/web/jobs?status=done",
    );
    expect(trail.hrefAsLeft("/org/acme/projects")).toBe("/org/acme/projects");
  });

  it("returns the place only to people who come back", () => {
    const trail = trailOf(JOBS);
    trail.setScrollTop(840);
    open(trail, JOB);
    expect(open(trail, JOBS, true)).toMatchObject({
      scrollTop: 840,
      leftFor: "/org/acme/projects/web/jobs/job_1",
    });

    open(trail, JOB);
    // From the navigation the list starts at its top.
    expect(open(trail, JOBS)).toBeNull();
  });

  it("keeps a list's filters for people who come back, not for those who open it again", () => {
    const trail = trailOf(JOBS);
    trail.keep("jobs", '"open"');
    open(trail, JOB);
    expect(trail.keptText("jobs")).toBeUndefined();
    open(trail, JOBS, true);
    expect(trail.keptText("jobs")).toBe('"open"');

    open(trail, JOB);
    open(trail, JOBS);
    expect(trail.keptText("jobs")).toBeUndefined();
  });

  it("survives a reload", () => {
    const trail = trailOf(MY_JOBS, JOB);
    const reloaded = new TrailStore();
    reloaded.restore(trail.serialize());
    open(reloaded, JOB, true);
    expect(reloaded.origin?.href).toBe(MY_JOBS);

    // The same after a link that loads the page in full.
    const loaded = new TrailStore();
    loaded.restore(trailOf(MY_JOBS).serialize(), MY_JOBS);
    open(loaded, JOB);
    expect(loaded.origin?.href).toBe(MY_JOBS);

    reloaded.restore("not JSON");
    expect(reloaded.origin).toBeNull();
  });

  it("keeps encoded addresses as they are", () => {
    const page = "/en/org/acme/issues/a%2Fb";
    expect(trailOf(page, JOB).origin?.href).toBe(page);
  });
});
