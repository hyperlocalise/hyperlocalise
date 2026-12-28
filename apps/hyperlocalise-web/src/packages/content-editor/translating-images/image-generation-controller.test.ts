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
import { describe, expect, it, vi } from "vite-plus/test";

import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { ContentEditorStaleFileError } from "@/packages/content-editor/working-together/file-save";
import { ContentEditorImageGenerationController } from "./image-generation-controller";
import { ContentEditorImageGenerationStore } from "./image-generation-store";

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, resolve, reject };
}

const hero: ContentEditorSegment = {
  id: "hero",
  key: "hero.png",
  index: 1,
  sourceText: "",
  targetText: "",
  sourceLocale: "en",
  targetLocale: "fr",
  status: "pending",
};

class OutOfCredit extends Error {}

function setup() {
  const store = new ContentEditorImageGenerationStore();
  return {
    store,
    controller: new ContentEditorImageGenerationController(
      store,
      (error) => error instanceof OutOfCredit,
    ),
  };
}

describe("ContentEditorImageGenerationController", () => {
  it("tracks a running generation and clears it on success", async () => {
    const { store, controller } = setup();
    const pending = deferred();
    const work = vi.fn(() => pending.promise);

    const running = controller.generate(hero, "de", work);
    expect(store.get("hero", "de")).toMatchObject({
      segmentId: "hero",
      locale: "de",
      status: "running",
      startedAt: expect.any(Number),
    });
    expect(store.runningCount).toBe(1);
    expect(work).toHaveBeenCalledWith(hero, "de", { signal: expect.any(AbortSignal) });

    pending.resolve();
    await running;
    expect(store.get("hero", "de")).toBeUndefined();
    expect(store.runningCount).toBe(0);
  });

  it("keeps a failed generation after the work rejects", async () => {
    const { store, controller } = setup();
    await controller.generate(hero, "fr", () => Promise.reject(new Error("unavailable")));
    expect(store.get("hero", "fr")?.status).toBe("failed");
    expect(store.runningCount).toBe(0);
  });

  it("remembers when a generation was refused for used-up AI credit", async () => {
    const { store, controller } = setup();
    await controller.generate(hero, "fr", () => Promise.reject(new OutOfCredit("used up")));
    await controller.generate(hero, "de", () => Promise.reject(new Error("unavailable")));

    expect(store.get("hero", "fr")).toMatchObject({ status: "failed", aiCreditExhausted: true });
    expect(store.get("hero", "de")).toMatchObject({ status: "failed", aiCreditExhausted: false });
  });

  it("marks a request that aborts on its own as failed instead of leaving it running", async () => {
    const { store, controller } = setup();
    await controller.generate(hero, "fr", () =>
      Promise.reject(new DOMException("The operation timed out", "AbortError")),
    );
    expect(store.get("hero", "fr")?.status).toBe("failed");
  });

  it("retries after a failure", async () => {
    const { store, controller } = setup();
    await controller.generate(hero, "fr", () => Promise.reject(new Error("unavailable")));

    const work = vi.fn(() => Promise.resolve());
    await controller.generate(hero, "fr", work);
    expect(work).toHaveBeenCalledOnce();
    expect(store.get("hero", "fr")).toBeUndefined();
  });

  it("does not start a second request for the same image and locale", async () => {
    const { controller } = setup();
    const pending = deferred();
    const work = vi.fn(() => pending.promise);

    const first = controller.generate(hero, "de", work);
    await controller.generate(hero, "de", work);
    expect(work).toHaveBeenCalledTimes(1);

    pending.resolve();
    await first;
  });

  it("aborts in-flight requests and drops progress on cancelAll", async () => {
    const { store, controller } = setup();
    let signal!: AbortSignal;
    const running = controller.generate(hero, "de", (_, __, options) => {
      signal = options!.signal!;
      return new Promise<void>((_, reject) => {
        signal.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });
    await controller.generate(hero, "fr", () => Promise.reject(new Error("unavailable")));

    controller.cancelAll();
    expect(signal.aborted).toBe(true);
    expect(store.get("hero", "fr")).toBeUndefined();
    await running;
    expect(store.get("hero", "de")).toBeUndefined();
  });

  it("does not mark a newer run failed when a cancelled request rejects", async () => {
    const { store, controller } = setup();
    const firstWork = deferred();
    const first = controller.generate(hero, "de", () => firstWork.promise);
    controller.cancelAll();

    const secondWork = deferred();
    const second = controller.generate(hero, "de", () => secondWork.promise);
    expect(store.get("hero", "de")?.status).toBe("running");

    firstWork.reject(new Error("unavailable"));
    await first;
    expect(store.get("hero", "de")?.status).toBe("running");

    secondWork.resolve();
    await second;
    expect(store.get("hero", "de")).toBeUndefined();
  });

  it("does not clear a newer run when a cancelled request succeeds", async () => {
    const { store, controller } = setup();
    const firstWork = deferred();
    const first = controller.generate(hero, "de", () => firstWork.promise);
    controller.cancelAll();

    const secondWork = deferred();
    const second = controller.generate(hero, "de", () => secondWork.promise);

    firstWork.resolve();
    await first;
    expect(store.get("hero", "de")?.status).toBe("running");

    secondWork.resolve();
    await second;
    expect(store.get("hero", "de")).toBeUndefined();
  });

  it("passes on that an approved image may be replaced", async () => {
    const { controller } = setup();
    const work = vi.fn(() => Promise.resolve());
    await controller.generate(hero, "de", work, { force: true });
    expect(work).toHaveBeenCalledWith(hero, "de", {
      force: true,
      signal: expect.any(AbortSignal),
    });
  });

  describe("edit", () => {
    const current = new Blob(["current"]);
    const prepared = { image: new Blob(["image"]), mask: new Blob(["mask"]), references: [] };
    const drawing = { kind: "removeBackground" } as const;
    const ports = () => ({
      loadImage: vi.fn(() => Promise.resolve(current)),
      prepareEdit: vi.fn(() => Promise.resolve(prepared)),
      editImage: vi.fn(() => Promise.resolve()),
    });

    it("loads the image, prepares it and sends both", async () => {
      const { store, controller } = setup();
      const steps = ports();
      const running = controller.edit(
        hero,
        "de",
        { imageSrc: "/hero-de.png", drawing, force: true },
        steps,
      );
      expect(store.get("hero", "de")?.status).toBe("running");
      await running;

      expect(steps.loadImage).toHaveBeenCalledWith("/hero-de.png", expect.any(AbortSignal));
      expect(steps.prepareEdit).toHaveBeenCalledWith(current, drawing);
      expect(steps.editImage).toHaveBeenCalledWith(hero, "de", {
        ...prepared,
        request: { kind: "removeBackground" },
        force: true,
        signal: expect.any(AbortSignal),
      });
      expect(store.get("hero", "de")).toBeUndefined();
    });

    it("names the image it was drawn on, and remembers when a newer one refused it", async () => {
      const { store, controller } = setup();
      const steps = {
        ...ports(),
        editImage: vi.fn(() =>
          Promise.reject(new ContentEditorStaleFileError("changed", { theirsSrc: null })),
        ),
      };
      await controller.edit(
        hero,
        "de",
        { imageSrc: "/api/orgs/acme/projects/project_1/assets/file_1", drawing },
        steps,
      );
      expect(steps.editImage).toHaveBeenCalledWith(
        hero,
        "de",
        expect.objectContaining({ baseFileId: "file_1" }),
      );
      expect(store.get("hero", "de")).toMatchObject({ status: "failed", imageChanged: true });
    });

    it("fails without sending anything when the image does not load", async () => {
      const { store, controller } = setup();
      const steps = { ...ports(), loadImage: () => Promise.reject(new Error("gone")) };
      await controller.edit(hero, "de", { imageSrc: "/hero-de.png", drawing }, steps);
      expect(steps.editImage).not.toHaveBeenCalled();
      expect(store.get("hero", "de")?.status).toBe("failed");
    });

    it("sends nothing when it is cancelled while the image is prepared", async () => {
      const { store, controller } = setup();
      let finishPreparing!: () => void;
      const steps = {
        ...ports(),
        prepareEdit: vi.fn(
          () =>
            new Promise<typeof prepared>((resolve) => {
              finishPreparing = () => resolve(prepared);
            }),
        ),
      };
      const running = controller.edit(hero, "de", { imageSrc: "/hero-de.png", drawing }, steps);
      await vi.waitFor(() => expect(steps.prepareEdit).toHaveBeenCalled());

      controller.invalidateFileScope();
      finishPreparing();
      await running;
      expect(steps.editImage).not.toHaveBeenCalled();
      expect(store.get("hero", "de")).toBeUndefined();
    });
  });
});
