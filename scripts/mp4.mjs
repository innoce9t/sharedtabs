// SharedTabs. Copyright (C) 2026 Ahsan Nawazish. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: ADDITIONAL-TERMS.md (LICENSE.txt in the download)
// Puts H.264 frames from Chrome's own encoder into an MP4 file. One video track, constant frame rate, no B-frames.
const u16 = (...n) => { const b = Buffer.alloc(n.length * 2); n.forEach((v, i) => b.writeUInt16BE(v, i * 2)); return b; };
const u32 = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((v, i) => b.writeUInt32BE(v, i * 4)); return b; };
const box = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(body.length + 8), Buffer.from(type), body]); };
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

// frames: [{ key, data }], avcC: the encoder's decoder configuration. Colours are BT.709.
export function makeMp4({ frames, avcC, width, height, fps }) {
  const STEP = 1000;
  const scale = fps * STEP;
  const length = frames.length * STEP;
  const ftyp = box('ftyp', Buffer.from('isom'), u32(512), Buffer.from('isomiso2avc1mp41'));
  const moov = (start) => {
    const avc1 = box('avc1', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), Buffer.alloc(32), u16(24, 0xffff),
      box('avcC', avcC), box('colr', Buffer.from('nclx'), u16(1, 1, 1), Buffer.from([0])));
    const stbl = box('stbl',
      box('stsd', u32(0, 1), avc1),
      box('stts', u32(0, 1, frames.length, STEP)),
      box('stss', u32(0, frames.filter((f) => f.key).length, ...frames.flatMap((f, i) => (f.key ? [i + 1] : [])))),
      box('stsc', u32(0, 1, 1, frames.length, 1)),
      box('stsz', u32(0, 0, frames.length, ...frames.map((f) => f.data.length))),
      box('stco', u32(0, 1, start)));
    const minf = box('minf', box('vmhd', u32(1, 0, 0)), box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))), stbl);
    const mdia = box('mdia', box('mdhd', u32(0, 0, 0, scale, length), u16(0x55c4, 0)), box('hdlr', u32(0, 0), Buffer.from('vide'), u32(0, 0, 0), Buffer.from('Video\0')), minf);
    const tkhd = box('tkhd', u32(3, 0, 0, 1, 0, length, 0, 0, 0, 0), MATRIX, u32(width * 65536, height * 65536));
    return box('moov', box('mvhd', u32(0, 0, 0, scale, length, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, u32(0, 0, 0, 0, 0, 0, 2)), box('trak', tkhd, mdia));
  };
  const start = ftyp.length + moov(0).length + 8;
  return Buffer.concat([ftyp, moov(start), box('mdat', ...frames.map((f) => f.data))]);
}
