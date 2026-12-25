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
import { makeAutoObservable, observable } from "mobx";

/** Someone else in the open file. Their name can be empty. */
export type ContentEditorPresencePerson = {
  userId: string;
  name: string;
  /** They have typed in the string, rather than only opened it. */
  editing: boolean;
};

/** One open tab of someone else, and the string it is on. */
export type ContentEditorPresencePeer = {
  userId: string;
  userName: string;
  keyId: string;
  editing: boolean;
};

type FilePeers = { targetLocale: string; peers: readonly ContentEditorPresencePeer[] };

/** Who else is in the open list's files, and on which string. Live sync writes it. */
export class ContentEditorPresenceStore {
  private readonly files = observable.map<string, FilePeers>([], { deep: false });

  constructor() {
    makeAutoObservable<this, "files">(this, {
      files: false,
      peopleOn: false,
      peopleIn: false,
      peopleInFile: false,
      stringsWithPeople: false,
    });
  }

  /** `fileKey` names one file in one language: see {@link presenceFileKey}. */
  setPeers(fileKey: string, targetLocale: string, peers: readonly ContentEditorPresencePeer[]) {
    if (peers.length > 0) this.files.set(fileKey, { targetLocale, peers });
    else this.files.delete(fileKey);
  }

  clear() {
    this.files.clear();
  }

  private get byString() {
    const strings = new Map<string, ContentEditorPresencePeer[]>();
    for (const { targetLocale, peers } of this.files.values()) {
      for (const peer of peers) {
        if (!peer.keyId) continue;
        const key = stringKey(peer.keyId, targetLocale);
        const others = strings.get(key);
        if (others) others.push(peer);
        else strings.set(key, [peer]);
      }
    }
    return strings;
  }

  /** The people on any of these strings, those who are typing first. */
  peopleOn(segmentIds: readonly string[], targetLocale: string): ContentEditorPresencePerson[] {
    const { byString } = this;
    if (byString.size === 0) return [];
    return uniquePeople(
      segmentIds.flatMap((segmentId) => byString.get(stringKey(segmentId, targetLocale)) ?? []),
    );
  }

  /** Everyone in one file in this language, on any of its strings, those who are typing first. */
  peopleInFile(fileId: string, targetLocale: string): ContentEditorPresencePerson[] {
    return uniquePeople(this.files.get(presenceFileKey(fileId, targetLocale))?.peers ?? []);
  }

  /** The strings of one file that someone is on, in an order that stays put. */
  stringsWithPeople(fileId: string, targetLocale: string): string[] {
    const peers = this.files.get(presenceFileKey(fileId, targetLocale))?.peers ?? [];
    return [...new Set(peers.flatMap(({ keyId }) => (keyId ? [keyId] : [])))].sort(compare);
  }

  /** Everyone in the open files in this language. */
  peopleIn(targetLocale: string): ContentEditorPresencePerson[] {
    return uniquePeople(
      [...this.files.values()].flatMap((file) =>
        file.targetLocale === targetLocale ? file.peers : [],
      ),
      (left, right) => compare(left.userId, right.userId),
    );
  }
}

/** Names one file in one language. */
export const presenceFileKey = (fileId: string, targetLocale: string) =>
  `${fileId}\0${targetLocale}`;

const stringKey = (segmentId: string, targetLocale: string) => `${segmentId}\0${targetLocale}`;

const compare = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

/** One entry for each person, however many tabs they have open, in an order that stays put. */
function uniquePeople(
  peers: readonly ContentEditorPresencePeer[],
  order = (left: ContentEditorPresencePerson, right: ContentEditorPresencePerson) =>
    Number(right.editing) - Number(left.editing) || compare(left.userId, right.userId),
) {
  const people = new Map<string, ContentEditorPresencePerson>();
  for (const peer of peers) {
    const person = people.get(peer.userId);
    if (person) person.editing ||= peer.editing;
    else
      people.set(peer.userId, {
        userId: peer.userId,
        name: peer.userName.trim(),
        editing: peer.editing,
      });
  }
  return [...people.values()].sort(order);
}
