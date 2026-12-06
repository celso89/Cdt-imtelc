/* Gerador de QR Code (byte mode, níveis M e H) — implementação própria, sem dependências. */
(function (g) {
  const ECC = { M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26], H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28] };
  const BLK = { M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16], H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25] };
  const FMT = { M: 0, H: 2 };
  const raw = v => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const a = Math.floor(v / 7) + 2; r -= (25 * a - 10) * a - 55; if (v >= 7) r -= 36; } return r; };
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; };
  const divisor = d => { const r = new Array(d).fill(0); r[d - 1] = 1; let root = 1; for (let i = 0; i < d; i++) { for (let j = 0; j < d; j++) { r[j] = mul(r[j], root); if (j + 1 < d) r[j] ^= r[j + 1]; } root = mul(root, 2); } return r; };
  const rem = (data, div) => { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => r[i] ^= mul(c, f)); } return r; };
  const bit = (x, i) => ((x >>> i) & 1) !== 0;

  function encode(text, level) {
    level = level || 'M';
    const bytes = Array.from(new TextEncoder().encode(text));
    let ver = 1;
    for (; ver <= 20; ver++) { const cap = Math.floor(raw(ver) / 8) - ECC[level][ver] * BLK[level][ver]; if (4 + (ver < 10 ? 8 : 16) + bytes.length * 8 <= cap * 8) break; }
    if (ver > 20) throw new Error('Texto demasiado longo para o QR');
    const bits = []; const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
    put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
    const capBits = (Math.floor(raw(ver) / 8) - ECC[level][ver] * BLK[level][ver]) * 8;
    put(0, Math.min(4, capBits - bits.length)); while (bits.length % 8) bits.push(0);
    for (let p = 0xEC; bits.length < capBits; p ^= 0xEC ^ 0x11) put(p, 8);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    // blocos + ECC
    const nb = BLK[level][ver], el = ECC[level][ver], rc = Math.floor(raw(ver) / 8), ns = nb - rc % nb, sl = Math.floor(rc / nb), dv = divisor(el);
    const blocks = []; for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k + sl - el + (i < ns ? 0 : 1)); k += d.length; const e = rem(d, dv); if (i < ns) d.push(0); blocks.push(d.concat(e)); }
    const all = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== sl - el || j >= ns) all.push(b[i]); });
    // matriz
    const size = ver * 4 + 17; const M = Array.from({ length: size }, () => new Array(size).fill(false)); const F = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, v) => { M[y][x] = v; F[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (x, y) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), xx = x + dx, yy = y + dy; if (xx >= 0 && xx < size && yy >= 0 && yy < size) set(xx, yy, d !== 2 && d !== 4); } };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    if (ver > 1) { const na = Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2; const pos = [6]; for (let p = size - 7; pos.length < na; p -= step) pos.splice(1, 0, p);
      pos.forEach((px, i) => pos.forEach((py, j) => { if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); })); }
    const fmt = mask => { const d = (FMT[level] << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((d << 10) | r) ^ 0x5412;
      for (let i = 0; i <= 5; i++) set(8, i, bit(b, i)); set(8, 7, bit(b, 6)); set(8, 8, bit(b, 7)); set(7, 8, bit(b, 8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(b, i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(b, i)); for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(b, i)); set(8, size - 8, true); };
    fmt(0);
    if (ver >= 7) { let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25); const b = (ver << 12) | r; for (let i = 0; i < 18; i++) { const c = bit(b, i), a = size - 11 + i % 3, bb = Math.floor(i / 3); set(a, bb, c); set(bb, a, c); } }
    let k = 0; for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - v : v; if (!F[y][x] && k < all.length * 8) { M[y][x] = bit(all[k >>> 3], 7 - (k & 7)); k++; } } }
    const apply = m => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let inv; switch (m) { case 0: inv = (x + y) % 2 === 0; break; case 1: inv = y % 2 === 0; break; case 2: inv = x % 3 === 0; break; case 3: inv = (x + y) % 3 === 0; break; case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break; case 5: inv = x * y % 2 + x * y % 3 === 0; break; case 6: inv = (x * y % 2 + x * y % 3) % 2 === 0; break; default: inv = ((x + y) % 2 + x * y % 3) % 2 === 0; } if (!F[y][x] && inv) M[y][x] = !M[y][x]; } };
    const penalty = () => { let p = 0; const line = a => { let run = 1; for (let i = 1; i < size; i++) { if (a[i] === a[i - 1]) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } };
      for (let i = 0; i < size; i++) { line(M[i]); line(M.map(r => r[i])); }
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3; }
      const pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], pat2 = pat.slice().reverse(); const chk = a => { for (let i = 0; i + 11 <= a.length; i++) { const s = a.slice(i, i + 11).map(Number); if (s.every((v, j) => v === pat[j]) || s.every((v, j) => v === pat2[j])) p += 40; } };
      for (let i = 0; i < size; i++) { chk(M[i]); chk(M.map(r => r[i])); }
      let dark = 0; M.forEach(r => r.forEach(c => { if (c) dark++; })); p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10; return p; };
    let best = 0, bp = 1e9; for (let m = 0; m < 8; m++) { apply(m); fmt(m); const p = penalty(); if (p < bp) { bp = p; best = m; } apply(m); }
    apply(best); fmt(best);
    return { size, modules: M, version: ver };
  }

  /* Desenha o QR num <canvas> com logótipo ao centro (usa nível H). */
  function draw(canvas, text, opts) {
    opts = opts || {}; const qr = encode(text, opts.logo ? 'H' : 'M'); const q = opts.square ? 4 : 3, n = qr.size + q * 2, px = opts.size || 640, s = px / n;
    canvas.width = canvas.height = px; const c = canvas.getContext('2d');
    c.fillStyle = opts.bg || '#fff'; c.fillRect(0, 0, px, px); c.fillStyle = opts.fg || '#07124a';
    if (opts.square) {
      const cell = Math.floor(px / n), start = Math.floor((px - qr.size * cell) / 2);
      if (cell < 1) throw new Error('QR demasiado pequeno.');
      qr.modules.forEach((row, y) => row.forEach((on, x) => { if (on) c.fillRect(start + x * cell, start + y * cell, cell, cell); }));
      return qr;
    }
    const rr = (x, y, w, h, r) => { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); c.fill(); };
    const inFinder = (x, y) => (x < 8 && y < 8) || (x >= qr.size - 8 && y < 8) || (x < 8 && y >= qr.size - 8);
    for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.modules[y][x] && !inFinder(x, y)) rr((x + q) * s, (y + q) * s, s * 1.02, s * 1.02, s * 0.28);
    [[0, 0], [qr.size - 7, 0], [0, qr.size - 7]].forEach(([fx, fy]) => { const X = (fx + q) * s, Y = (fy + q) * s; c.fillStyle = opts.fg || '#07124a'; rr(X, Y, 7 * s, 7 * s, s * 1.6); c.fillStyle = opts.bg || '#fff'; rr(X + s, Y + s, 5 * s, 5 * s, s * 1.0); c.fillStyle = opts.accent || '#8a1538'; rr(X + 2 * s, Y + 2 * s, 3 * s, 3 * s, s * 0.7); c.fillStyle = opts.fg || '#07124a'; });
    if (opts.logo) { const w = px * 0.2, h = w * 1.2, x = (px - w) / 2, y = (px - h) / 2; c.fillStyle = opts.bg || '#fff'; rr(x - s * 0.8, y - s * 0.8, w + s * 1.6, h + s * 1.6, s * 1.6); c.drawImage(opts.logo, x, y, w, h); }
    return qr;
  }
  g.QR = { encode, draw };
})(window);
