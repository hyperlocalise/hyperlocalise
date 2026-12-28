// @vitest-environment happy-dom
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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { returnToPlace } from "./return-to-place";

const LEFT_FOR = "/org/acme/projects/web/jobs/job_2/strings";

function visitOf(scrollTop: number) {
  return { pathname: "/org/acme/jobs", search: "", scrollTop, leftFor: LEFT_FOR };
}

/** A list whose rows are not there yet, so that it can't scroll further than `limit`. */
function openList() {
  document.body.innerHTML = `<div data-page-scroll><ul></ul></div>`;
  const area = document.querySelector<HTMLElement>("[data-page-scroll]")!;
  let limit = 0;
  let top = 0;
  Object.defineProperty(area, "scrollTop", {
    get: () => top,
    set: (value: number) => {
      top = Math.min(value, limit);
    },
  });
  return {
    area,
    load() {
      limit = 2000;
      area.querySelector("ul")!.innerHTML = [1, 2, 3]
        .map((n) => `<li><a href="/en/org/acme/projects/web/jobs/job_${n}">Job ${n}</a></li>`)
        .join("");
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("returnToPlace", () => {
  it("waits for the rows, then marks and focuses the one that was opened", async () => {
    const list = openList();
    const onDone = vi.fn();
    returnToPlace(visitOf(840), onDone);
    await vi.advanceTimersByTimeAsync(500);
    expect(list.area.scrollTop).toBe(0);

    list.load();
    await vi.advanceTimersByTimeAsync(500);
    expect(list.area.scrollTop).toBe(840);
    expect(document.activeElement?.textContent).toBe("Job 2");
    expect(document.querySelector("[data-came-back]")?.textContent).toBe("Job 2");
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("marks a row that is not part of a table or list by its tag", async () => {
    const list = openList();
    list.load();
    const link = list.area.querySelector<HTMLElement>("a[href$=job_2]")!;
    const row = document.createElement("div");
    row.dataset.listRow = "job_2";
    list.area.append(row);
    row.append(link);
    returnToPlace(visitOf(0), vi.fn());
    await vi.advanceTimersByTimeAsync(500);
    expect(row.hasAttribute("data-came-back")).toBe(true);
  });

  it("shows the opened row in a board column that scrolls on its own", async () => {
    const list = openList();
    list.load();
    const column = list.area.querySelector("ul")!;
    const link = column.querySelector<HTMLElement>("a[href$=job_2]")!;
    Object.defineProperties(column, {
      scrollHeight: { value: 3000 },
      clientHeight: { value: 400 },
    });
    column.getBoundingClientRect = () => new DOMRect(0, 100, 300, 400);
    link.getBoundingClientRect = () => new DOMRect(0, 1200 - column.scrollTop, 300, 100);
    returnToPlace(visitOf(0), vi.fn());
    await vi.advanceTimersByTimeAsync(500);
    expect(link.getBoundingClientRect().top).toBe(250);
  });

  it("leaves the page to a person who scrolls first", async () => {
    const list = openList();
    const onDone = vi.fn();
    returnToPlace(visitOf(840), onDone);
    window.dispatchEvent(new Event("wheel"));
    list.load();
    await vi.advanceTimersByTimeAsync(500);
    expect(list.area.scrollTop).toBe(0);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("gives up on a list that never gets that long again", async () => {
    openList();
    const onDone = vi.fn();
    returnToPlace(visitOf(840), onDone);
    await vi.advanceTimersByTimeAsync(4000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
