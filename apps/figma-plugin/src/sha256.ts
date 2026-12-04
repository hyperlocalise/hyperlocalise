// Pure-JS SHA-256 for contexts without `crypto.subtle`.
// Figma plugin UI iframes have an opaque origin and are not secure contexts, so Web Crypto's
// `subtle` API is undefined there. PKCE needs SHA-256 to derive the code challenge.

const ROUND_CONSTANTS = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const INITIAL_HASH = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

const BLOCK_BYTES = 64;
const SCHEDULE_WORDS = 64;
const HASH_WORDS = 8;

function rotateRight(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

/** Indexed read that satisfies noUncheckedIndexedAccess; every index here is in range. */
function wordAt(words: Uint32Array, index: number): number {
  return words[index] ?? 0;
}

export function sha256(message: Uint8Array): Uint8Array {
  const bitLength = message.length * 8;
  const paddedLength = Math.ceil((message.length + 9) / BLOCK_BYTES) * BLOCK_BYTES;
  const padded = new Uint8Array(paddedLength);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(paddedLength - 4, bitLength >>> 0);

  const hash = Uint32Array.from(INITIAL_HASH);
  const schedule = new Uint32Array(SCHEDULE_WORDS);
  const state = new Uint32Array(HASH_WORDS);

  for (let offset = 0; offset < paddedLength; offset += BLOCK_BYTES) {
    for (let i = 0; i < 16; i++) {
      schedule[i] = view.getUint32(offset + i * 4);
    }
    for (let i = 16; i < SCHEDULE_WORDS; i++) {
      const w15 = wordAt(schedule, i - 15);
      const w2 = wordAt(schedule, i - 2);
      const s0 = rotateRight(w15, 7) ^ rotateRight(w15, 18) ^ (w15 >>> 3);
      const s1 = rotateRight(w2, 17) ^ rotateRight(w2, 19) ^ (w2 >>> 10);
      schedule[i] = wordAt(schedule, i - 16) + s0 + wordAt(schedule, i - 7) + s1;
    }

    state.set(hash);
    for (let i = 0; i < SCHEDULE_WORDS; i++) {
      const a = wordAt(state, 0);
      const e = wordAt(state, 4);
      const s1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const choice = (e & wordAt(state, 5)) ^ (~e & wordAt(state, 6));
      const temp1 =
        wordAt(state, 7) + s1 + choice + wordAt(ROUND_CONSTANTS, i) + wordAt(schedule, i);
      const s0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const majority =
        (a & wordAt(state, 1)) ^ (a & wordAt(state, 2)) ^ (wordAt(state, 1) & wordAt(state, 2));
      // Shift h<-g<-f<-e<-d<-c<-b<-a, then write the new a and e (Uint32Array wraps mod 2^32).
      state.copyWithin(1, 0, HASH_WORDS - 1);
      state[4] = wordAt(state, 4) + temp1;
      state[0] = temp1 + s0 + majority;
    }

    for (let i = 0; i < HASH_WORDS; i++) {
      hash[i] = wordAt(hash, i) + wordAt(state, i);
    }
  }

  const digest = new Uint8Array(32);
  const digestView = new DataView(digest.buffer);
  hash.forEach((word, index) => digestView.setUint32(index * 4, word));
  return digest;
}
