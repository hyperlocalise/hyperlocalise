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
import type { Key } from "./gen/harmonia/v1/entities_pb";
import type { ScopeView } from "./harmonia-client";
import { editedKey } from "./replica";

/** Files with more strings than this are followed in parts. HL-1138 measured whole ones up to it. */
export const MAX_WHOLE_FILE_STRINGS = 50_000;
/**
 * The most strings in one part. A part is usually one page of the list, so this only counts when many
 * rows come at once. BenchmarkFileStringsScope: fewer strings make every change dearer to check,
 * more do not make opening them cheaper.
 */
export const MAX_PART_STRINGS = 250;

/** What a view of some of a file's strings knows about the file. */
export type PartialFile = {
  /** Strings that were in the view and that the file has lost. Those scrolled away are not here. */
  removed: ReadonlySet<string>;
  /** Strings that are followed and have not arrived yet. */
  isLoading: boolean;
  /** Strings added to the file since it is followed. */
  added: ReadonlyMap<string, Key>;
  /** Another value once strings may have been added or removed. */
  strings: string | undefined;
  /** Another value once any string or translation changed. */
  content: string | undefined;
};
/** A file's rows. `partial` is set when they are only those of some of its strings. */
export type FileView = ScopeView & { partial?: PartialFile };

type Part = {
  segmentIds: ReadonlySet<string>;
  view?: ScopeView;
  /** The strings it had while it was live. A part that is read again after a reset can lack some. */
  known: Set<string>;
  stop: () => void;
};

/** How many strings the file had when its activity was first read. */
export function fileStringCount(activity: ScopeView) {
  const mark = activity.lists.get("size")?.mark;
  return mark === undefined ? undefined : Number(mark);
}

/**
 * Follows some strings of a large file, and shows them as one view of the file.
 *
 * A string is in one part for as long as the file is open: the page of the list it came with. Parts
 * come and go as the person scrolls, and strings that leave the view that way were not deleted: see
 * {@link PartialFile.removed}.
 */
export class FileParts {
  /** The part of every string that the list has loaded. */
  private readonly partOf = new Map<string, readonly string[]>();
  /** Those that are followed, the ones needed last at the end. */
  private readonly followed = new Map<readonly string[], Part>();
  private activity: ScopeView | undefined;
  private removed: ReadonlySet<string> = new Set();

  constructor(
    /** Follows strings of the file, and returns what stops it. */
    private readonly subscribe: (
      keyIds: readonly string[],
      listener: (view: ScopeView) => void,
    ) => () => void,
    private readonly show: (view: FileView) => void,
  ) {}

  /** How many parts are followed. */
  get size() {
    return this.followed.size;
  }

  /** Whether the string is in a part that is followed. */
  follows(segmentId: string) {
    const part = this.partOf.get(segmentId);
    return part !== undefined && this.followed.has(part);
  }

  receiveActivity(activity: ScopeView) {
    this.activity = activity;
    this.publish();
  }

  /** Puts the strings that the list loaded since the last time in parts of their own. */
  load(segmentIds: readonly string[]) {
    const fresh = [...new Set(segmentIds)].filter((id) => !this.partOf.has(id));
    for (let start = 0; start < fresh.length; start += MAX_PART_STRINGS) {
      const part = fresh.slice(start, start + MAX_PART_STRINGS);
      for (const id of part) this.partOf.set(id, part);
    }
  }

  /**
   * Follows the parts of these strings, the most needed first, up to a limit. Parts followed before
   * stay while there is room, so that scrolling back finds them current.
   */
  follow(segmentIds: Iterable<string>, limit: number) {
    const needed = new Set<readonly string[]>();
    for (const id of segmentIds) {
      if (needed.size >= limit) break;
      const part = this.partOf.get(id);
      if (part) needed.add(part);
    }
    const kept = [...this.followed.keys()].filter((part) => !needed.has(part));
    const room = Math.max(0, limit - needed.size);
    const dropped = kept.slice(0, Math.max(0, kept.length - room));
    for (const part of dropped) {
      this.followed.get(part)?.stop();
      this.followed.delete(part);
    }
    for (const part of needed) {
      const current = this.followed.get(part);
      this.followed.delete(part);
      this.followed.set(part, current ?? this.start(part));
    }
    if (dropped.length > 0) this.publish();
  }

  stop() {
    for (const part of this.followed.values()) part.stop();
    this.followed.clear();
    this.partOf.clear();
  }

  private start(keyIds: readonly string[]): Part {
    const part: Part = { segmentIds: new Set(keyIds), known: new Set(), stop: () => {} };
    part.stop = this.subscribe(keyIds, (view) => {
      if (this.followed.get(keyIds) !== part) return;
      part.view = view;
      if (view.status === "live") for (const id of view.keys.keys()) part.known.add(id);
      this.publish();
    });
    return part;
  }

  private publish() {
    const { activity } = this;
    if (!activity) return;
    const parts = [...this.followed.values()];
    // While the file is live, a part that is not would show rows that may be out of date.
    const shown = parts.filter(
      ({ view }) => view && (activity.status !== "live" || view.status === "live"),
    );
    const merge = <K extends "keys" | "rows" | "comments" | "locks">(kind: K): ScopeView[K] =>
      new Map(
        shown.flatMap(({ view }) => [...(view![kind] as ReadonlyMap<string, unknown>)]),
      ) as unknown as ScopeView[K];
    const covers = (segmentId: string) => shown.some((part) => part.segmentIds.has(segmentId));
    const comments = merge("comments");
    // Until the file is live nobody acts on these, so they wait to be told as new.
    if (activity.status === "live") this.removed = removedStrings(parts, this.removed);
    // A part has its rows and the unsent edits in them from the same moment. The file's activity
    // only speaks for edits to strings that no part shows.
    const elsewhere = activity.pending.filter((edit) => {
      const segmentId = editedKey({ comments }, edit);
      return segmentId === undefined || !covers(segmentId);
    });
    this.show({
      ...activity,
      keys: merge("keys"),
      rows: merge("rows"),
      comments,
      locks: merge("locks"),
      pending: [...elsewhere, ...shown.flatMap(({ view }) => view!.pending)],
      partial: {
        removed: this.removed,
        isLoading: parts.some(({ view }) => !view || view.status === "connecting"),
        added: activity.keys,
        strings: activity.lists.get("strings")?.mark,
        content: activity.lists.get("content")?.mark,
      },
    });
  }
}

/** What the parts have lost. A part that is not live says nothing new: what was known of it stays. */
function removedStrings(parts: readonly Part[], before: ReadonlySet<string>) {
  return new Set(
    parts.flatMap(({ known, view }) =>
      [...known].filter((id) => (view?.status === "live" ? !view.keys.has(id) : before.has(id))),
    ),
  );
}
