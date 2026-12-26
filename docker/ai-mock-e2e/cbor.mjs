// The part of CBOR (RFC 8949) that AWS Textract's requests and replies use. The AWS SDK for Go sends
// CBOR instead of JSON, which has no way to hold an image's bytes.

const NUMBER = 0;
const BYTES = 2;
const TEXT = 3;
const LIST = 4;
const MAP = 5;
const OTHER = 7;
/** Where a list or map says it goes on until the break byte, instead of how long it is. */
const OPEN_ENDED = 31;
const BREAK = 0xff;
const FLOAT_32 = 0xfa;
const SIMPLE_VALUES = { 20: false, 21: true, 22: null };

/** Reads one value: a map, list, text, bytes, whole number, boolean or null. */
export function decodeCbor(buffer) {
  let at = 0;

  function readLength(info) {
    if (info < 24) {
      return info;
    }
    if (info > 27) {
      throw new Error(`The AI mock does not read this CBOR length: ${info}`);
    }
    const size = 2 ** (info - 24);
    const length = size === 8 ? Number(buffer.readBigUInt64BE(at)) : buffer.readUIntBE(at, size);
    at += size;
    return length;
  }

  /** Calls `read` as often as the head says, or until the break byte. */
  function repeat(info, read) {
    if (info !== OPEN_ENDED) {
      for (let left = readLength(info); left > 0; left -= 1) {
        read();
      }
      return;
    }
    while (buffer[at] !== BREAK) {
      read();
    }
    at += 1;
  }

  function readValue() {
    const head = buffer.readUInt8(at);
    at += 1;
    const type = head >> 5;
    const info = head & 31;
    if (type === MAP) {
      const entries = [];
      repeat(info, () => entries.push([readValue(), readValue()]));
      return Object.fromEntries(entries);
    }
    if (type === LIST) {
      const items = [];
      repeat(info, () => items.push(readValue()));
      return items;
    }
    if (type === BYTES || type === TEXT) {
      const length = readLength(info);
      const bytes = buffer.subarray(at, at + length);
      at += length;
      return type === TEXT ? bytes.toString("utf8") : bytes;
    }
    if (type === NUMBER) {
      return readLength(info);
    }
    if (type === OTHER && info in SIMPLE_VALUES) {
      return SIMPLE_VALUES[info];
    }
    throw new Error(`The AI mock does not read this CBOR value: ${head}`);
  }

  return readValue();
}

function encodeHead(type, length) {
  const head = Buffer.alloc(5);
  // Always with a length of four bytes, which is valid for any length.
  head.writeUInt8((type << 5) | 26);
  head.writeUInt32BE(length, 1);
  return head;
}

/** Writes maps, lists, texts and numbers. A number is written as a fraction: Textract's all are. */
export function encodeCbor(value) {
  if (typeof value === "number") {
    const bytes = Buffer.alloc(5);
    bytes.writeUInt8(FLOAT_32);
    bytes.writeFloatBE(value, 1);
    return bytes;
  }
  if (typeof value === "string") {
    const bytes = Buffer.from(value);
    return Buffer.concat([encodeHead(TEXT, bytes.length), bytes]);
  }
  if (Array.isArray(value)) {
    return Buffer.concat([encodeHead(LIST, value.length), ...value.map(encodeCbor)]);
  }
  const entries = Object.entries(value);
  return Buffer.concat([encodeHead(MAP, entries.length), ...entries.flat().map(encodeCbor)]);
}
