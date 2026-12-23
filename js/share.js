// Hand the photos off: the phone's share sheet, or one zip file.
const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
export async function zip(files) {
  const parts = [], dir = []; let off = 0;
  for (const f of files) {
    const n = new TextEncoder().encode(f.name), b = new Uint8Array(await f.blob.arrayBuffer()), h = new DataView(new ArrayBuffer(30)), c = crc(b);
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [12, 0x21, 2], [14, c, 4], [18, b.length, 4], [22, b.length, 4], [26, n.length, 2]].forEach(([o, v, s]) => s === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true));
    const e = new DataView(new ArrayBuffer(46)); [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [14, 0x21, 2], [16, c, 4], [20, b.length, 4], [24, b.length, 4], [28, n.length, 2], [42, off, 4]].forEach(([o, v, s]) => s === 4 ? e.setUint32(o, v, true) : e.setUint16(o, v, true));
    parts.push(h.buffer, n, b); dir.push(e.buffer, n); off += 30 + n.length + b.length;
  }
  const size = dir.reduce((a, b) => a + b.byteLength, 0), z = new DataView(new ArrayBuffer(22)); z.setUint32(0, 0x06054b50, true); z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, size, true); z.setUint32(16, off, true);
  return new Blob([...parts, ...dir, z.buffer], { type: 'application/zip' });
}
export const canShare = files => { try { return !!navigator.canShare?.({ files }); } catch { return false; } };
export const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
