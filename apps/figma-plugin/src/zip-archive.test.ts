import { describe, expect, it } from "vite-plus/test";

import { crc32, createZip, readStoredZip } from "./zip-archive";

const encoder = new TextEncoder();

describe("crc32", () => {
  it("matches the standard check value", () => {
    expect(crc32(encoder.encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe("createZip", () => {
  const entries = () => [
    { path: "manifest.json", bytes: encoder.encode('{"format":"hlpreview"}') },
    { path: "images/Café.png", bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]) },
    { path: "empty.css", bytes: new Uint8Array() },
  ];

  it("reads back the same entries in order", () => {
    // Compare plain arrays: jsdom and Node have different Uint8Array classes.
    const plain = (list: Array<{ path: string; bytes: Uint8Array }>) =>
      list.map((entry) => ({ path: entry.path, bytes: [...entry.bytes] }));
    expect(plain(readStoredZip(createZip(entries())))).toEqual(plain(entries()));
  });

  it("always gives the same bytes for the same files", () => {
    expect([...createZip(entries())]).toEqual([...createZip(entries())]);
  });

  it("ends with a central directory that lists every entry", () => {
    const archive = createZip(entries());
    const view = new DataView(archive.buffer);
    const end = archive.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(3);
    const centralStart = view.getUint32(end + 16, true);
    expect(view.getUint32(centralStart, true)).toBe(0x02014b50);
    // UTF-8 names are flagged, so readers decode “Café” correctly.
    expect(view.getUint16(centralStart + 8, true) & 0x0800).toBe(0x0800);
  });
});
