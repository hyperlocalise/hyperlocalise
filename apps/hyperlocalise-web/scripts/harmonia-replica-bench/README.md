# Harmonia replica benchmark (HL-1138)

How large a file can be before the browser copy of it (the replica) is too slow or too big.

- `run.ts`: measures the client's own codec, record code and `IndexedDbReplica` on made-up text. It
  needs no database. The usage is at the top of the file.
- `run-in-browser.ts`: the same in an installed browser, such as Safari. No heap or size on disk.
- `limit.ts`: what a limit on the replica's size depends on (HL-1106). It fills the database with many
  files, in Chromium, Firefox or Safari's engine.

## Results, 23 December 2026

These numbers led to storing rows in chunks of 500. "Today" and "one change: blocked" are the layout
before that, with a whole file in one record. The scripts now measure the chunks.

Apple M2, 16 GB, Chromium 161. Medians of 3 runs. "Blocked" is the longest time the page could not
react. Editor rendering and the network are not included.

| Segments              | Snapshot | Decode | Load from replica | One change: blocked | In chunks of 500: blocked | Heap   | On disk |
| --------------------- | -------- | ------ | ----------------- | ------------------- | ------------------------- | ------ | ------- |
| 1,000                 | 0.4 MB   | 5 ms   | 3 ms              | 2 ms                | 0.4 ms                    | 1 MB   | 0.2 MB  |
| 10,000                | 3.7 MB   | 31 ms  | 17 ms             | 14 ms               | 1 ms                      | 10 MB  | 1.9 MB  |
| 25,000                | 9.2 MB   | 73 ms  | 41 ms             | 36 ms               | 2 ms                      | 25 MB  | 4.5 MB  |
| 50,000                | 18 MB    | 154 ms | 96 ms             | 73 ms               | 4 ms                      | 50 MB  | 9 MB    |
| 100,000               | 37 MB    | 334 ms | 189 ms            | 146 ms              | 9 ms                      | 99 MB  | 18 MB   |
| 200,000 (earlier run) | 73 MB    | 766 ms | 402 ms            | 317 ms              | not run                   | 198 MB | 36 MB   |

- **One change** is a colleague saving one string. The client stored the whole file again.
- **One record for each row** makes a change cheap too, but the first store of 100,000 segments took
  8.1 s, against 0.17 s today and 0.13 s in chunks of 500.
- **Electron 45.8** (Iris's version, not the Iris app) was at most about 25% slower in the main
  table, with the same sizes.
- **48 open files** of 5,000 segments used 241 MB of heap, and 308 MB with texts about three times as
  long. The editor follows at most 48.
- **Longer texts** changed the size and heap, and hardly the times.

## Slower computers

Chromium with its CPU slowed down, 2 runs. How long one change blocks the page, in ms:

| Segments | 1x  | 2x  | 4x  | 6x  | 4x, in chunks | 6x, in chunks |
| -------- | --- | --- | --- | --- | ------------- | ------------- |
| 5,000    | 8   | 16  | 31  | 48  | 3             | 3             |
| 10,000   | 15  | 31  | 78  | 96  | 4             | 5             |
| 25,000   | 38  | 81  | 178 | 260 | 10            | 15            |
| 50,000   | 77  | 165 | 344 | 531 | 19            | 28            |

Loading 50,000 segments from the replica took 0.4 s at 4x and 0.7 s at 6x.

## Safari and Firefox

Safari 26.1 and Playwright's Firefox 162 on the same M2, 2 runs. Times in ms:

| Segments | Safari: one change blocks | In chunks | Firefox: one change blocks | In chunks |
| -------- | ------------------------- | --------- | -------------------------- | --------- |
| 5,000    | 15                        | 1         | 12                         | 1         |
| 10,000   | 32                        | 1         | 22                         | 1         |
| 25,000   | 69                        | 1         | 66                         | 1         |
| 50,000   | 156                       | 2         | 113                        | 2         |

**Safari does not free the space of the copy that a change replaces.** `storage.estimate` for one
file of 10,000 segments, one run each:

| Changes | Today  | Added by the changes, in chunks of 500 |
| ------- | ------ | -------------------------------------- |
| 0       | 5.7 MB | 0 MB                                   |
| 20      | 119 MB | 3 MB                                   |
| 60      | 346 MB | 9 MB                                   |
| 150     | 856 MB | 23 MB                                  |

The space was still taken 15 s after the database was closed, and after a reload. Whether Safari
frees it later, such as when it quits, was not tested. Deleting a database did not lower the figure
within the same page either. Firefox and Chromium stayed near the size of one copy.

## How large the replica may become

28 December 2026, before rows had a database of their own. Files of 5,000 strings, Apple M2,
Playwright's Chromium and Firefox, and Safari's engine in a small window. "Counted" is the size of the
rows as the client sends them. "Clear all" is what signing out did, the slowest of one to six runs.

| Counted | Strings   | On disk: Chromium, Firefox, Safari | Clear all: Chromium, Firefox, Safari |
| ------- | --------- | ---------------------------------- | ------------------------------------ |
| 35 MB   | 100,000   | 31, 36, 64 MB                      | 98, 60, 77 ms                        |
| 100 MB  | 270,000   | 83, 96, 185 MB                     | 121, 520, 303 ms                     |
| 250 MB  | 700,000   | 215, 249, 450 MB                   | 283, 388, 815 ms                     |
| 500 MB  | 1,400,000 | 428, 497, 900 MB                   | 534, 1,159, 2,940 ms                 |

- **The limit is 100 MB, counted.** Signing out waits at most a second for the rows to go. At 250 MB a
  computer half as fast would need longer than that.
- **A fuller database is hardly slower.** Loading a file took 9 to 25 ms, and 65 ms in Firefox at
  500 MB. One change took 1 to 4 ms.
- **The space of removed files is used again** in all three. Only Chromium also gives it back.
- **Clearing the rows left them in the browser's files** in Firefox and Safari, also after a restart.
  Deleting the database removed them, in 3 to 68 ms.
- **Japanese text** took as much space as Latin text.

With the rows in a database of their own, signing out at 270,000 strings took 95, 10 and 24 ms, and no
rows were found in the browser's files afterwards. The replica counts about a fifth more than the
client receives, so its 100 MB are about 230,000 strings.

## Limits of these numbers

- Slowing the CPU does not slow the disk or memory, so a real old laptop can be worse.
- The made-up text repeats, so the gzipped and on-disk sizes are lower than for real text. Count on
  up to the snapshot size on disk.
- There are no comments or locks in the data.
