// 指板と鍵盤のSVGを組み立てる

const FRET_W = 56;
const NUT_X = 72;
const STRING_GAP = 34;
const TOP = 30;
const INLAY_SINGLE = [3, 5, 7, 9, 15, 17, 19, 21];
const INLAY_DOUBLE = [12, 24];

export function fretboardGeometry(nStrings, frets) {
  const width = NUT_X + frets * FRET_W + 16;
  const height = TOP + (nStrings - 1) * STRING_GAP + 44;
  return { width, height };
}

function noteXRaw(f) {
  return f === 0 ? NUT_X - 32 : NUT_X + (f - 0.5) * FRET_W;
}

function stringY(s, nStrings) {
  // s=0 が最低音弦。最低音弦を一番下に描く
  return TOP + (nStrings - 1 - s) * STRING_GAP;
}

function esc(t) {
  return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/**
 * @param {object} o
 * @param {number[]} o.tuning 低音弦から順のMIDI番号
 * @param {number} o.frets
 * @param {boolean} o.lefty
 * @param {boolean} o.inlays
 * @param {boolean} o.fretNums
 * @param {Array} o.markers {s,f,label,fill,text,opacity,ring,small,pulse,cls}
 * @param {Array} o.lines {s1,f1,s2,f2,color,dashed,opacity}
 * @param {string[]} o.stringLabels
 */
export function fretboardSVG(o) {
  const n = o.tuning.length;
  const { width, height } = fretboardGeometry(n, o.frets);
  const X = (x) => (o.lefty ? width - x : x);
  const yTop = stringY(n - 1, n);
  const yBot = stringY(0, n);
  const parts = [];
  parts.push(`<svg viewBox="0 0 ${width} ${height}" class="fb-svg" role="img" aria-label="指板">`);

  // 指板の木部
  const boardX1 = X(NUT_X);
  const boardX2 = X(NUT_X + o.frets * FRET_W);
  parts.push(
    `<rect class="fb-wood" x="${Math.min(boardX1, boardX2)}" y="${yTop - 14}" width="${Math.abs(boardX2 - boardX1)}" height="${yBot - yTop + 28}" rx="3"/>`
  );

  // インレイ
  if (o.inlays) {
    const midY = (yTop + yBot) / 2;
    for (let f = 1; f <= o.frets; f++) {
      const x = X(noteXRaw(f));
      if (INLAY_SINGLE.includes(f)) parts.push(`<circle class="fb-inlay" cx="${x}" cy="${midY}" r="6"/>`);
      if (INLAY_DOUBLE.includes(f)) {
        const off = (yBot - yTop) / 4;
        parts.push(`<circle class="fb-inlay" cx="${x}" cy="${midY - off}" r="6"/>`);
        parts.push(`<circle class="fb-inlay" cx="${x}" cy="${midY + off}" r="6"/>`);
      }
    }
  }

  // フレット線
  for (let f = 0; f <= o.frets; f++) {
    const x = X(NUT_X + f * FRET_W);
    parts.push(
      `<line class="${f === 0 ? 'fb-nut' : 'fb-fret'}" x1="${x}" y1="${yTop - 14}" x2="${x}" y2="${yBot + 14}"/>`
    );
  }

  // 弦
  for (let s = 0; s < n; s++) {
    const y = stringY(s, n);
    const w = 0.8 + (1 - s / Math.max(1, n - 1)) * 1.6; // 低音弦ほど太く
    parts.push(`<line class="fb-string" x1="${X(NUT_X - 46)}" y1="${y}" x2="${X(NUT_X + o.frets * FRET_W)}" y2="${y}" stroke-width="${w.toFixed(2)}"/>`);
    if (o.stringLabels) {
      parts.push(`<text class="fb-strlabel" x="${X(11)}" y="${y + 4}" text-anchor="middle">${esc(o.stringLabels[s])}</text>`);
    }
  }

  // フレット番号
  if (o.fretNums) {
    for (let f = 0; f <= o.frets; f++) {
      parts.push(`<text class="fb-fretnum" x="${X(noteXRaw(f))}" y="${yBot + 32}" text-anchor="middle">${f}</text>`);
    }
  }

  // 同じ高さの音を結ぶ線
  for (const l of o.lines || []) {
    const x1 = X(noteXRaw(l.f1));
    const x2 = X(noteXRaw(l.f2));
    const y1 = stringY(l.s1, n);
    const y2 = stringY(l.s2, n);
    parts.push(
      `<line class="fb-link" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${l.color}" opacity="${l.opacity ?? 0.8}"${l.dashed ? ' stroke-dasharray="5 4"' : ''}/>`
    );
  }

  // クリック用の透明な当たり判定（全マス）
  for (let s = 0; s < n; s++) {
    for (let f = 0; f <= o.frets; f++) {
      parts.push(
        `<rect class="fb-hit" data-s="${s}" data-f="${f}" x="${X(noteXRaw(f)) - FRET_W / 2}" y="${stringY(s, n) - STRING_GAP / 2}" width="${FRET_W}" height="${STRING_GAP}"/>`
      );
    }
  }

  // マーカー
  for (const m of o.markers) {
    const x = X(noteXRaw(m.f));
    const y = stringY(m.s, n);
    const r = m.small ? 7 : 13;
    parts.push(`<g class="fb-marker ${m.cls || ''}" data-s="${m.s}" data-f="${m.f}" opacity="${m.opacity ?? 1}">`);
    if (m.ring) parts.push(`<circle cx="${x}" cy="${y}" r="${r + 3.5}" class="fb-ring" stroke="${m.ring}"/>`);
    parts.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${m.fill}"/>`);
    if (m.label && !m.small) {
      const fs = m.label.length > 2 ? 10 : 12;
      parts.push(`<text x="${x}" y="${y + fs * 0.36}" text-anchor="middle" font-size="${fs}" fill="${m.text}">${esc(m.label)}</text>`);
    }
    parts.push(`</g>`);
  }

  parts.push(`</svg>`);
  return parts.join('');
}

const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];

/**
 * @param {object} o
 * @param {number} o.start 開始MIDI（Cであること）
 * @param {number} o.octaves
 * @param {Map<number,{fill:string,text:string,label:string,opacity:number}>} o.keys
 */
export function pianoSVG(o) {
  const WW = 28;
  const WH = 104;
  const BW = 17;
  const BH = 64;
  const whites = [];
  const blacks = [];
  let wi = 0;
  const end = o.start + o.octaves * 12;
  for (let m = o.start; m <= end; m++) {
    const pc = m % 12;
    if (WHITE_PCS.includes(pc)) {
      whites.push({ m, x: wi * WW });
      wi++;
    } else {
      blacks.push({ m, x: wi * WW - BW / 2 });
    }
  }
  const width = wi * WW + 1;
  const parts = [`<svg viewBox="0 0 ${width} ${WH + 2}" class="pn-svg" role="img" aria-label="鍵盤">`];
  const key = (k, isBlack) => {
    const info = o.keys.get(k.m);
    const w = isBlack ? BW : WW;
    const h = isBlack ? BH : WH;
    parts.push(`<g class="pn-key ${isBlack ? 'pn-black' : 'pn-white'}" data-midi="${k.m}">`);
    parts.push(`<rect x="${k.x + 0.5}" y="0.5" width="${w - 1}" height="${h}" rx="3"/>`);
    if (info) {
      const cy = h - (isBlack ? 12 : 14);
      parts.push(
        `<circle cx="${k.x + w / 2}" cy="${cy}" r="${isBlack ? 7.5 : 10}" fill="${info.fill}" opacity="${info.opacity ?? 1}"/>`
      );
      if (info.label) {
        parts.push(
          `<text x="${k.x + w / 2}" y="${cy + 3.5}" text-anchor="middle" font-size="${isBlack ? 8 : 10}" fill="${info.text}" opacity="${info.opacity ?? 1}">${esc(info.label)}</text>`
        );
      }
    }
    parts.push(`</g>`);
  };
  whites.forEach((k) => key(k, false));
  blacks.forEach((k) => key(k, true));
  parts.push('</svg>');
  return parts.join('');
}
