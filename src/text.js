// From Singing Studio's js/media/timing.js.
export function decodeText(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8);
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8);
  let s;
  try {
    s = new TextDecoder('utf-8', { fatal: true }).decode(u8);
  } catch {
    s = new TextDecoder('windows-1252').decode(u8);
  }
  return s.replace(/^﻿/, '');
}
