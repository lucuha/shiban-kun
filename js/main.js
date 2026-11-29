import {
  SCALES, CHORDS, TUNINGS, DIATONIC, PROGRESSIONS,
  MAX_STRINGS, MIN_STRINGS, TUNING_MIN, TUNING_MAX,
  noteName, intervalName, findItem, midiToFreq,
} from './theory.js';
import { fretboardSVG, pianoSVG } from './render.js';
import { playNote, playSequence, strum, setVolume, startPitch, stopPitch, isListening, setPitchMinFreq } from './audio.js';

// ---------- 状態 ----------
const STORAGE_KEY = 'shiban-kun:v1';

const DEFAULTS = {
  root: 0,
  kind: 'scale',
  scaleId: 'major',
  chordId: 'maj',
  label: 'note',
  showOutside: false,
  showLines: false,
  showOctLines: false,
  dim: 'dim',
  tuningId: 'standard',
  tuning: TUNINGS[0].notes.slice(),
  frets: 15,
  color: 'interval',
  acc: 'auto',
  tension: false,
  lefty: false,
  inlays: true,
  fretNums: true,
  volume: 0.6,
  theme: 'dark',
  quizMode: 'name',
  quizRange: '0-12',
  quizNotes: 'natural',
  quizTimer: '0',
  best: {},
};

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const st = { ...DEFAULTS, ...JSON.parse(raw) };
      if (!Array.isArray(st.tuning) || st.tuning.length < MIN_STRINGS || st.tuning.length > MAX_STRINGS) {
        st.tuning = DEFAULTS.tuning.slice();
        st.tuningId = DEFAULTS.tuningId;
      }
      return st;
    }
  } catch (_) { /* 保存領域が使えない環境では既定値で動かす */ }
  return { ...DEFAULTS, tuning: DEFAULTS.tuning.slice() };
}

const S = load();
const focus = new Set(); // 注目中の音（ピッチクラス）
let tool = 'play';
let tab = 'explore';
let detected = null; // マイクで検出した音 {midi, cents, freq}
let flashKey = null; // 直前に鳴らした位置 "s:f"

function save() {
  try {
    const { ...persist } = S;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persist));
  } catch (_) { /* 保存できなくても動作は続ける */ }
}

// ---------- ユーティリティ ----------
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
// 臨時記号の表記。auto はキーと度数から ♯/♭ を選ぶ
const FLAT_ROOTS = new Set([1, 3, 5, 8, 10]); // D♭ E♭ F A♭ B♭
const NEUTRAL = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const isBlack = (pc) => [1, 3, 6, 8, 10].includes(pc);
const octave = (midi) => Math.floor(midi / 12) - 1;

// キーの文脈で表記する（指板・構成音）
function nn(pc) {
  pc = ((pc % 12) + 12) % 12;
  if (S.acc !== 'auto') return noteName(pc, S.acc === 'flat');
  const iv = (pc - S.root + 12) % 12;
  const set = currentSet();
  let flatIv = intervalName(iv).includes('♭');
  if (iv === 6 && !set.has(5)) flatIv = false; // リディアン等は ♯4
  if (iv === 8 && !set.has(7)) flatIv = false; // オーギュメントは ♯5
  return noteName(pc, flatIv || FLAT_ROOTS.has(S.root));
}
// キーに依らない表記（弦名・チューナー・キー選択）
function xn(pc) {
  pc = ((pc % 12) + 12) % 12;
  if (S.acc !== 'auto') return noteName(pc, S.acc === 'flat');
  return NEUTRAL[pc];
}
// トレーニング用。auto のときは黒鍵を両方の名前で出す
function qn(pc) {
  pc = ((pc % 12) + 12) % 12;
  if (S.acc !== 'auto' || !isBlack(pc)) return xn(pc);
  return `${noteName(pc, false)}/${noteName(pc, true)}`;
}
const xmn = (midi) => xn(midi) + octave(midi);
const qmn = (midi) => qn(midi) + octave(midi);
const currentItem = () => (S.kind === 'chord' ? findItem('chord', S.chordId) : findItem('scale', S.scaleId));
const currentSet = () => new Set(currentItem().iv);

// 注目中の音が今のスケール／コードに1つも無いときは、注目を効かせない
function focusActive() {
  if (!focus.size) return false;
  const set = currentSet();
  return [...focus].some((pc) => set.has((pc - S.root + 12) % 12));
}

const IV_COLORS = ['#ff5a5f', '#ff9f43', '#ffd166', '#c5e86c', '#4cd17a', '#2ec4b6', '#48b5e8', '#4f8cff', '#8b7bff', '#b06cff', '#e46cd8', '#ff7fae'];

function colorFor(iv) {
  if (S.color === 'root') return iv === 0 ? { fill: '#ff5a5f', text: '#111' } : { fill: '#5b8def', text: '#fff' };
  return { fill: IV_COLORS[iv], text: '#111' };
}

// コードのテンション表記（9・11・13）にするかどうか。和音の文脈で判断する
function ivLabel(iv) {
  if (S.kind !== 'chord' || !S.tension) return intervalName(iv);
  const set = currentSet();
  const hasThird = set.has(3) || set.has(4);
  const hasSeventh = set.has(10) || set.has(11);
  const rules = {
    1: true,
    2: hasThird,
    3: set.has(4),
    5: hasThird,
    6: set.has(7),
    8: set.has(7),
    9: hasSeventh,
  };
  return intervalName(iv, { tension: !!rules[iv] });
}

let toastTimer = 0;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

function rangeFrets() {
  const r = S.quizRange;
  if (r === 'all') return [0, S.frets];
  const [a, b] = r.split('-').map(Number);
  return [Math.min(a, S.frets), Math.min(b, S.frets)];
}

// ---------- 指板の描画 ----------
function explorerMarkers() {
  const set = currentSet();
  const markers = [];
  const visible = new Map(); // "s:f" -> {iv, midi}
  for (let s = 0; s < S.tuning.length; s++) {
    for (let f = 0; f <= S.frets; f++) {
      const midi = S.tuning[s] + f;
      const pc = midi % 12;
      const iv = (pc - S.root + 12) % 12;
      const inSet = set.has(iv);
      if (!inSet && !S.showOutside) continue;
      let opacity = 1;
      if (focusActive() && !focus.has(pc)) {
        if (S.dim === 'hide') continue;
        opacity = 0.22;
      }
      let fill;
      let text;
      if (inSet) ({ fill, text } = colorFor(iv));
      else { fill = '#3b4050'; text = '#aab'; }
      const label = S.label === 'note' ? nn(pc) : S.label === 'interval' ? ivLabel(iv) : '';
      const m = { s, f, fill, text, label, opacity: inSet ? opacity : opacity * 0.8 };
      if (iv === 0 && inSet) m.ring = 'var(--text)';
      if (detected && detected.midi === midi) { m.ring = '#fff'; m.cls = 'pulse'; m.opacity = 1; }
      if (flashKey === `${s}:${f}`) m.cls = (m.cls || '') + ' flash-ok';
      markers.push(m);
      if (opacity === 1 && inSet) visible.set(`${s}:${f}`, { iv, midi });
    }
  }
  // マイクで検出した音がスケール外でも見せる
  if (detected) {
    for (let s = 0; s < S.tuning.length; s++) {
      const f = detected.midi - S.tuning[s];
      if (f < 0 || f > S.frets) continue;
      if (markers.some((m) => m.s === s && m.f === f)) continue;
      markers.push({ s, f, fill: '#ffffff', text: '#111', label: nn(detected.midi % 12), ring: '#fff', cls: 'pulse' });
    }
  }
  const lines = [];
  if (S.showLines) {
    for (let s = 0; s < S.tuning.length - 1; s++) {
      const diff = S.tuning[s + 1] - S.tuning[s];
      for (let f = 0; f <= S.frets; f++) {
        const a = visible.get(`${s}:${f}`);
        const f2 = f - diff;
        if (!a || f2 < 0) continue;
        if (!visible.has(`${s + 1}:${f2}`)) continue;
        lines.push({ s1: s, f1: f, s2: s + 1, f2, color: colorFor(a.iv).fill, dashed: diff !== 5 });
      }
    }
  }
  if (S.showOctLines) {
    for (const [k, a] of visible) {
      const [s, f] = k.split(':').map(Number);
      for (let s2 = s + 2; s2 <= Math.min(s + 3, S.tuning.length - 1); s2++) {
        const f2 = a.midi + 12 - S.tuning[s2];
        if (f2 < 0 || f2 > S.frets || Math.abs(f2 - f) > 4) continue;
        if (!visible.has(`${s2}:${f2}`)) continue;
        lines.push({ s1: s, f1: f, s2, f2, color: colorFor(a.iv).fill, dashed: true, opacity: 0.55 });
      }
    }
  }
  return { markers, lines };
}

function stringLabels() {
  return S.tuning.map((m) => xn(m % 12));
}

function renderBoard() {
  let data;
  if (tab === 'train' && quiz.active) data = quizMarkers();
  else data = explorerMarkers();
  $('#fretboard').innerHTML = fretboardSVG({
    tuning: S.tuning,
    frets: S.frets,
    lefty: S.lefty,
    inlays: S.inlays,
    fretNums: S.fretNums,
    stringLabels: stringLabels(),
    markers: data.markers,
    lines: data.lines,
  });
}

function renderPiano() {
  const keys = new Map();
  const lowest = Math.min(...S.tuning);
  const start = Math.floor(lowest / 12) * 12;
  const octaves = Math.max(2, Math.min(7, Math.ceil((Math.max(...S.tuning) + S.frets - start + 1) / 12)));
  if (tab === 'train' && quiz.active) {
    for (const [m, v] of quiz.pianoMarks) keys.set(m, v);
  } else {
    const set = currentSet();
    for (let m = start; m <= start + octaves * 12; m++) {
      const pc = m % 12;
      const iv = (pc - S.root + 12) % 12;
      if (!set.has(iv)) continue;
      let opacity = 1;
      if (focusActive() && !focus.has(pc)) {
        if (S.dim === 'hide') continue;
        opacity = 0.25;
      }
      const { fill, text } = colorFor(iv);
      const label = S.label === 'interval' ? ivLabel(iv) : S.label === 'note' ? nn(pc) : '';
      keys.set(m, { fill, text, label, opacity });
    }
    if (detected) keys.set(detected.midi, { fill: '#fff', text: '#111', label: nn(detected.midi % 12) });
  }
  $('#piano').style.minWidth = `${Math.max(520, octaves * 150)}px`;
  $('#piano').innerHTML = pianoSVG({ start, octaves, keys });
}

function renderInfo() {
  const item = currentItem();
  const rootName = nn(S.root);
  $('#setTitle').textContent = S.kind === 'chord' ? `${rootName}${item.sym}（${item.name}）` : `${rootName} ${item.name}`;
  const chips = item.iv.map((iv) => {
    const pc = (S.root + iv) % 12;
    const { fill, text } = colorFor(iv);
    const cls = ['chip'];
    if (focus.has(pc)) cls.push('is-focus');
    else if (focusActive()) cls.push('is-dim');
    return `<button class="${cls.join(' ')}" data-pc="${pc}" style="background:${fill};color:${text}" title="クリックで注目／解除">${nn(pc)}<small>${ivLabel(iv)}</small></button>`;
  });
  $('#setChips').innerHTML = chips.join('');
}

function renderControls() {
  $('#rootBtns').innerHTML = Array.from({ length: 12 }, (_, pc) =>
    `<button data-root="${pc}" class="${pc === S.root ? 'is-on' : ''}">${xn(pc)}</button>`).join('');
  $$('#kindSeg button').forEach((b) => b.classList.toggle('is-on', b.dataset.kind === S.kind));
  const list = S.kind === 'chord' ? CHORDS : SCALES;
  const curId = S.kind === 'chord' ? S.chordId : S.scaleId;
  $('#itemSelect').innerHTML = list.map((x) =>
    `<option value="${x.id}" ${x.id === curId ? 'selected' : ''}>${S.kind === 'chord' ? `${nn(S.root)}${x.sym} — ` : ''}${x.name}</option>`).join('');
  $$('#labelSeg button').forEach((b) => b.classList.toggle('is-on', b.dataset.label === S.label));
  $$('#toolSeg button').forEach((b) => b.classList.toggle('is-on', b.dataset.tool === tool));
  $$('#dimSeg button').forEach((b) => b.classList.toggle('is-on', b.dataset.dim === S.dim));
  $('#outsideChk').checked = S.showOutside;
  $('#linesChk').checked = S.showLines;
  $('#octLinesChk').checked = S.showOctLines;
  $('#diatonicBtns').innerHTML = DIATONIC.map((d, i) => {
    const pc = (progState.key ?? S.root) + d.iv;
    const c = findItem('chord', d.chord);
    return `<button data-dia="${i}" title="${d.deg}">${nn(pc % 12)}${c.sym}</button>`;
  }).join('');
}

function renderAll() {
  document.documentElement.dataset.theme = S.theme;
  renderControls();
  renderBoard();
  renderPiano();
  renderInfo();
  renderTunerStrings();
}

// ---------- 指板・鍵盤の操作 ----------
function onBoardPress(s, f, isFocusGesture) {
  const midi = S.tuning[s] + f;
  if (tab === 'train' && quiz.active) {
    quizBoardAnswer(s, f);
    return;
  }
  if (isFocusGesture || tool === 'focus') {
    toggleFocus(midi % 12);
    return;
  }
  playNote(midi);
  flashKey = `${s}:${f}`;
  renderBoard();
  setTimeout(() => { if (flashKey === `${s}:${f}`) { flashKey = null; } }, 400);
}

function toggleFocus(pc) {
  if (focus.has(pc)) focus.delete(pc);
  else focus.add(pc);
  renderBoard();
  renderPiano();
  renderInfo();
}

$('#fretboard').addEventListener('click', (e) => {
  const el = e.target.closest('[data-s]');
  if (!el) return;
  onBoardPress(Number(el.dataset.s), Number(el.dataset.f), e.shiftKey);
});
$('#fretboard').addEventListener('contextmenu', (e) => {
  const el = e.target.closest('[data-s]');
  if (!el) return;
  e.preventDefault();
  if (tab === 'train' && quiz.active) return;
  const midi = S.tuning[Number(el.dataset.s)] + Number(el.dataset.f);
  toggleFocus(midi % 12);
});

$('#piano').addEventListener('click', (e) => {
  const el = e.target.closest('[data-midi]');
  if (!el) return;
  const midi = Number(el.dataset.midi);
  if (tab === 'train' && quiz.active) {
    quizPianoAnswer(midi);
    return;
  }
  if (tool === 'focus' || e.shiftKey) toggleFocus(midi % 12);
  else playNote(midi);
});

$('#setChips').addEventListener('click', (e) => {
  const el = e.target.closest('[data-pc]');
  if (el) toggleFocus(Number(el.dataset.pc));
});

// ---------- コントロール ----------
$('#rootBtns').addEventListener('click', (e) => {
  const b = e.target.closest('[data-root]');
  if (!b) return;
  S.root = Number(b.dataset.root);
  if (!progState.timer) progState.key = null; // ダイアトニックの基準キーも変える
  save();
  renderAll();
});
$('#kindSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-kind]');
  if (!b) return;
  S.kind = b.dataset.kind;
  save();
  renderAll();
});
$('#itemSelect').addEventListener('change', (e) => {
  if (S.kind === 'chord') S.chordId = e.target.value;
  else S.scaleId = e.target.value;
  save();
  renderAll();
});
$('#labelSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-label]');
  if (!b) return;
  S.label = b.dataset.label;
  save();
  renderAll();
});
$('#toolSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tool]');
  if (!b) return;
  tool = b.dataset.tool;
  renderControls();
  toast(tool === 'focus' ? '注目モード：タップした音名だけを目立たせます' : '演奏モード：タップで音を鳴らします');
});
$('#dimSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-dim]');
  if (!b) return;
  S.dim = b.dataset.dim;
  save();
  renderAll();
});
$('#outsideChk').addEventListener('change', (e) => { S.showOutside = e.target.checked; save(); renderAll(); });
$('#linesChk').addEventListener('change', (e) => { S.showLines = e.target.checked; save(); renderAll(); });
$('#octLinesChk').addEventListener('change', (e) => { S.showOctLines = e.target.checked; save(); renderAll(); });
$('#clearFocusBtn').addEventListener('click', () => { focus.clear(); renderAll(); });
$('#shiftUpBtn').addEventListener('click', () => shiftRoot(1));
$('#shiftDownBtn').addEventListener('click', () => shiftRoot(-1));

function shiftRoot(d) {
  S.root = (S.root + d + 12) % 12;
  if (progState.key != null && !progState.timer) progState.key = (progState.key + d + 12) % 12;
  // 注目中の音も一緒に移す（度数の関係を保つ）
  const moved = Array.from(focus, (pc) => (pc + d + 12) % 12);
  focus.clear();
  moved.forEach((pc) => focus.add(pc));
  save();
  renderAll();
}

function voicing() {
  const base = 48 + S.root; // C3 基準
  return currentItem().iv.map((iv) => base + iv);
}

$('#playUpBtn').addEventListener('click', () => {
  const v = voicing();
  playSequence([...v, v[0] + 12], S.kind === 'chord' ? 0.22 : 0.18);
});
$('#strumBtn').addEventListener('click', () => {
  strum(S.kind === 'chord' ? voicing() : voicing().filter((_, i) => i % 2 === 0));
});

$('#diatonicBtns').addEventListener('click', (e) => {
  const b = e.target.closest('[data-dia]');
  if (!b) return;
  const d = DIATONIC[Number(b.dataset.dia)];
  const key = progState.key ?? S.root;
  if (progState.key == null) progState.key = S.root;
  S.root = (key + d.iv) % 12;
  S.kind = 'chord';
  S.chordId = d.chord;
  save();
  renderAll();
  strum(voicing());
});

// ---------- コード進行 ----------
const progState = { timer: 0, idx: 0, key: null, saved: null };

$('#progSelect').innerHTML = PROGRESSIONS.map((p, i) => `<option value="${i}">${p.name}</option>`).join('');

function progLabels(p, key) {
  return p.seq.map((di) => {
    const d = DIATONIC[di];
    return xn((key + d.iv) % 12) + findItem('chord', d.chord).sym;
  });
}

function renderProgNow() {
  const p = PROGRESSIONS[Number($('#progSelect').value)];
  const key = progState.timer ? progState.key : (progState.key ?? S.root);
  $('#progNow').innerHTML = progLabels(p, key)
    .map((l, i) => `<span class="${progState.timer && i === progState.idx ? 'is-now' : ''}">${l}</span>`).join('');
}

function progStep() {
  const p = PROGRESSIONS[Number($('#progSelect').value)];
  const d = DIATONIC[p.seq[progState.idx]];
  S.root = (progState.key + d.iv) % 12;
  S.kind = 'chord';
  S.chordId = d.chord;
  renderAll();
  renderProgNow();
  strum(voicing());
}

function stopProg() {
  clearInterval(progState.timer);
  progState.timer = 0;
  if (progState.saved) Object.assign(S, progState.saved);
  progState.saved = null;
  progState.key = null;
  $('#progBtn').textContent = '▶ 再生';
  renderAll();
  renderProgNow();
}

$('#progBtn').addEventListener('click', () => {
  if (progState.timer) { stopProg(); return; }
  progState.saved = { root: S.root, kind: S.kind, chordId: S.chordId };
  progState.key = progState.key ?? S.root;
  progState.idx = 0;
  const bpm = Math.max(40, Math.min(240, Number($('#progBpm').value) || 90));
  const ms = (60000 / bpm) * 4;
  progStep();
  progState.timer = setInterval(() => {
    const p = PROGRESSIONS[Number($('#progSelect').value)];
    progState.idx = (progState.idx + 1) % p.seq.length;
    progStep();
  }, ms);
  $('#progBtn').textContent = '■ 停止';
});
$('#progSelect').addEventListener('change', renderProgNow);

// ---------- タブ ----------
$$('.tab[data-tab]').forEach((b) => b.addEventListener('click', () => {
  tab = b.dataset.tab;
  $$('.tab[data-tab]').forEach((x) => x.classList.toggle('is-active', x === b));
  $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== tab; });
  $('#explorerSide').hidden = tab !== 'explore';
  $('.info-row').hidden = tab === 'train' && quiz.active;
  if (tab !== 'train' && quiz.active) stopQuiz(false);
  renderAll();
}));

// ---------- トレーニング ----------
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const quiz = {
  active: false, mode: 'name', score: 0, streak: 0, miss: 0, timeLeft: 0, timer: 0,
  target: null, // name/interval/keys: {s,f,midi}; find: {pc, positions:Set, found:Set}
  root: null, wrong: null, pianoMarks: new Map(), lockUntil: 0, micPc: null, micCount: 0,
};

function quizPool() {
  const [a, b] = rangeFrets();
  const pool = [];
  for (let s = 0; s < S.tuning.length; s++) {
    for (let f = a; f <= b; f++) {
      const midi = S.tuning[s] + f;
      if (S.quizNotes === 'natural' && !NATURAL.includes(midi % 12)) continue;
      pool.push({ s, f, midi });
    }
  }
  return pool;
}

const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];

function nextQuestion() {
  quiz.wrong = null;
  quiz.pianoMarks = new Map();
  const pool = quizPool();
  if (!pool.length) { toast('出題範囲に音がありません'); stopQuiz(false); return; }
  if (quiz.mode === 'find') {
    const pcs = [...new Set(pool.map((p) => p.midi % 12))];
    let pc = rand(pcs);
    if (quiz.target && pcs.length > 1) while (pc === quiz.target.pc) pc = rand(pcs);
    const [a, b] = rangeFrets();
    const positions = new Set();
    for (let s = 0; s < S.tuning.length; s++) {
      for (let f = a; f <= b; f++) if ((S.tuning[s] + f) % 12 === pc) positions.add(`${s}:${f}`);
    }
    quiz.target = { pc, positions, found: new Set() };
    setPrompt(`${qn(pc)} をすべてタップ（残り ${positions.size}）`);
  } else if (quiz.mode === 'interval') {
    const r = rand(pool);
    const near = [];
    for (let s = 0; s < S.tuning.length; s++) {
      for (let f = Math.max(0, r.f - 4); f <= Math.min(S.frets, r.f + 4); f++) {
        if (s === r.s && f === r.f) continue;
        const iv = (S.tuning[s] + f - r.midi + 120) % 12;
        if (iv !== 0) near.push({ s, f, midi: S.tuning[s] + f });
      }
    }
    quiz.root = r;
    quiz.target = rand(near);
    setPrompt('R から見て「?」は何度？');
  } else {
    let t = rand(pool);
    if (quiz.target && pool.length > 1) while (t.s === quiz.target.s && t.f === quiz.target.f) t = rand(pool);
    quiz.target = t;
    setPrompt(quiz.mode === 'keys' ? '「?」の音を鍵盤でタップ' : '「?」の音名は？');
  }
  renderAnswers();
  renderBoard();
  renderPiano();
}

function setPrompt(text, cls = '') {
  const el = $('#quizPrompt');
  el.textContent = text;
  el.className = `quiz-prompt ${cls}`;
}

function quizMarkers() {
  const markers = [];
  const q = quiz;
  if (q.mode === 'find' && q.target) {
    for (const k of q.target.found) {
      const [s, f] = k.split(':').map(Number);
      markers.push({ s, f, fill: 'var(--ok)', text: '#111', label: qn(q.target.pc), cls: 'flash-ok' });
    }
  } else if (q.target) {
    if (q.mode === 'interval' && q.root) {
      markers.push({ s: q.root.s, f: q.root.f, fill: '#ff5a5f', text: '#111', label: 'R', ring: 'var(--text)' });
    }
    markers.push({ s: q.target.s, f: q.target.f, fill: '#ffd166', text: '#111', label: '?', ring: '#fff', cls: 'pulse' });
  }
  if (q.wrong) markers.push({ ...q.wrong, fill: 'var(--ng)', text: '#fff', label: '×', cls: 'flash-ng' });
  return { markers, lines: [] };
}

function renderAnswers() {
  const box = $('#quizAnswers');
  if (!quiz.active || quiz.mode === 'find' || quiz.mode === 'keys') { box.innerHTML = ''; return; }
  if (quiz.mode === 'interval') {
    box.innerHTML = Array.from({ length: 11 }, (_, i) => i + 1)
      .map((iv) => `<button data-ans="${iv}">${intervalName(iv)}</button>`).join('');
  } else {
    const pcs = S.quizNotes === 'natural' ? NATURAL : Array.from({ length: 12 }, (_, i) => i);
    box.innerHTML = pcs.map((pc) => `<button data-ans="${pc}">${qn(pc)}</button>`).join('');
  }
}

function correct(msg) {
  quiz.score++;
  quiz.streak++;
  setPrompt(msg || '正解！', 'ok');
  updateStats();
  quiz.lockUntil = performance.now() + 450;
  setTimeout(() => { if (quiz.active) nextQuestion(); }, 450);
}

function wrong(msg) {
  quiz.miss++;
  quiz.streak = 0;
  setPrompt(msg || 'ちがいます', 'ng');
  updateStats();
}

function updateStats() {
  $('#quizScore').textContent = quiz.score;
  $('#quizStreak').textContent = quiz.streak;
  $('#quizMiss').textContent = quiz.miss;
  $('#quizTime').textContent = quiz.timeLeft;
  const best = S.best[bestKey()];
  $('#quizBest').textContent = best != null ? best : '-';
}

function bestKey() {
  return `${S.quizMode}|${S.quizRange}|${S.quizNotes}|${S.quizTimer}`;
}

$('#quizAnswers').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ans]');
  if (!b || !quiz.active || performance.now() < quiz.lockUntil) return;
  const ans = Number(b.dataset.ans);
  if (quiz.mode === 'interval') {
    const iv = (quiz.target.midi - quiz.root.midi + 120) % 12;
    playSequence([quiz.root.midi, quiz.target.midi], 0.3);
    if (ans === iv) { b.classList.add('ok'); correct(`正解！ ${intervalName(iv)}`); }
    else { b.classList.add('ng'); wrong(`ちがいます（正解は ${intervalName(iv)}）`); }
  } else {
    const pc = quiz.target.midi % 12;
    playNote(quiz.target.midi);
    if (ans === pc) { b.classList.add('ok'); correct(`正解！ ${qn(pc)}`); }
    else { b.classList.add('ng'); wrong('ちがいます、もう一度'); }
  }
});

function quizBoardAnswer(s, f) {
  if (quiz.mode !== 'find' || performance.now() < quiz.lockUntil) return;
  const key = `${s}:${f}`;
  const midi = S.tuning[s] + f;
  playNote(midi);
  findHit(key, midi);
}

function findHit(key, midi) {
  const t = quiz.target;
  if (t.positions.has(key)) {
    if (t.found.has(key)) return;
    t.found.add(key);
    quiz.wrong = null;
    const left = t.positions.size - t.found.size;
    if (left === 0) correct(`${qn(t.pc)} を全部見つけました！`);
    else { setPrompt(`${qn(t.pc)} をすべてタップ（残り ${left}）`, 'ok'); renderBoard(); }
  } else {
    const [s, f] = key.split(':').map(Number);
    quiz.wrong = { s, f };
    wrong(`それは ${qn(midi % 12)}（残り ${t.positions.size - t.found.size}）`);
    renderBoard();
  }
}

function quizPianoAnswer(midi) {
  playNote(midi);
  if (quiz.mode !== 'keys' || performance.now() < quiz.lockUntil) return;
  const ok = midi === quiz.target.midi;
  const okOctave = midi % 12 === quiz.target.midi % 12;
  quiz.pianoMarks = new Map([[midi, { fill: ok ? 'var(--ok)' : okOctave ? '#ffd166' : 'var(--ng)', text: '#111', label: qn(midi % 12) }]]);
  if (ok) correct(`正解！ ${qmn(midi)}`);
  else if (okOctave) { quiz.pianoMarks.set(quiz.target.midi, { fill: 'var(--ok)', text: '#111', label: '○' }); correct(`音名は正解（実際の高さは ${qmn(quiz.target.midi)}）`); }
  else wrong('ちがいます、もう一度');
  renderPiano();
}

function quizMicInput(det) {
  if (!quiz.active || !$('#quizMicChk').checked || !det || performance.now() < quiz.lockUntil) {
    quiz.micCount = 0;
    return;
  }
  // 同じ音が数フレーム続いたら回答とみなす
  if (det.midi === quiz.micPc) quiz.micCount++;
  else { quiz.micPc = det.midi; quiz.micCount = 1; }
  if (quiz.micCount !== 6) return;
  const midi = det.midi;
  if (quiz.mode === 'find') {
    const hit = [...quiz.target.positions].find((k) => {
      const [s, f] = k.split(':').map(Number);
      return S.tuning[s] + f === midi && !quiz.target.found.has(k);
    });
    if (hit) findHit(hit, midi);
    else if (midi % 12 !== quiz.target.pc) wrong(`いまの音は ${qn(midi % 12)}`);
  } else if (quiz.mode === 'interval') {
    if (midi === quiz.target.midi) correct('正解！その音です');
    else wrong(`いまの音は ${qmn(midi)}`);
  } else if (midi % 12 === quiz.target.midi % 12) {
    correct(`正解！ ${qn(midi % 12)}`);
  } else {
    wrong(`いまの音は ${qn(midi % 12)}`);
  }
}

function startQuiz() {
  quiz.active = true;
  quiz.mode = S.quizMode;
  quiz.score = 0; quiz.streak = 0; quiz.miss = 0; quiz.target = null;
  quiz.timeLeft = Number(S.quizTimer);
  $('#quizStartBtn').textContent = 'ストップ';
  $('#quizTimeWrap').hidden = !quiz.timeLeft;
  $('.info-row').hidden = true;
  clearInterval(quiz.timer);
  if (quiz.timeLeft) {
    quiz.timer = setInterval(() => {
      quiz.timeLeft--;
      updateStats();
      if (quiz.timeLeft <= 0) stopQuiz(true);
    }, 1000);
  }
  if ($('#quizMicChk').checked && !isListening()) toggleMic();
  updateStats();
  nextQuestion();
}

function stopQuiz(finished) {
  clearInterval(quiz.timer);
  quiz.active = false;
  $('#quizStartBtn').textContent = 'スタート';
  $('.info-row').hidden = false;
  if (finished) {
    const k = bestKey();
    const prev = S.best[k];
    const isBest = prev == null || quiz.score > prev;
    if (isBest) { S.best[k] = quiz.score; save(); }
    setPrompt(`終了！ 正解 ${quiz.score} 問 / ミス ${quiz.miss}${isBest ? '（ベスト更新！）' : ''}`, 'ok');
  } else {
    setPrompt('種目を選んで「スタート」を押してください');
  }
  updateStats();
  renderAnswers();
  renderBoard();
  renderPiano();
}

$('#quizStartBtn').addEventListener('click', () => (quiz.active ? stopQuiz(Number(S.quizTimer) === 0 && quiz.score > 0) : startQuiz()));
$('#quizModeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mode]');
  if (!b) return;
  S.quizMode = b.dataset.mode;
  $$('#quizModeSeg button').forEach((x) => x.classList.toggle('is-on', x === b));
  save();
  if (quiz.active) startQuiz(); else updateStats();
});
for (const [id, key] of [['#quizRange', 'quizRange'], ['#quizNotes', 'quizNotes'], ['#quizTimer', 'quizTimer']]) {
  $(id).value = S[key];
  $(id).addEventListener('change', (e) => {
    S[key] = e.target.value;
    save();
    if (quiz.active) startQuiz(); else updateStats();
  });
}
$$('#quizModeSeg button').forEach((x) => x.classList.toggle('is-on', x.dataset.mode === S.quizMode));

// ---------- マイク・チューナー ----------
async function toggleMic() {
  const btn = $('#micBtn');
  if (isListening()) {
    stopPitch();
    btn.setAttribute('aria-pressed', 'false');
    detected = null;
    updateTuner(null);
    renderBoard();
    renderPiano();
    return;
  }
  try {
    await startPitch(onPitch, { minFreq: pitchFloor() });
    btn.setAttribute('aria-pressed', 'true');
    toast('マイク入力オン：弾いた音が指板に光ります');
  } catch (err) {
    toast('マイクを使えませんでした（ブラウザの許可を確認してください）');
  }
}
$('#micBtn').addEventListener('click', toggleMic);

// 一番低い弦の開放より少し下まで検出する（多弦ギター・ベース用）
function pitchFloor() {
  return midiToFreq(Math.min(...S.tuning)) * 0.9;
}

let lastDetKey = '';
let silentFrames = 0;
function onPitch(det) {
  if (det) silentFrames = 0;
  else if (++silentFrames < 8) return; // 一瞬の途切れは無視
  updateTuner(det);
  quizMicInput(det);
  const key = det ? String(det.midi) : '';
  if (key === lastDetKey) return;
  lastDetKey = key;
  detected = det;
  if (!(tab === 'train' && quiz.active)) { renderBoard(); renderPiano(); }
}

function updateTuner(det) {
  const note = $('#tunerNote');
  if (!det) {
    note.textContent = '--';
    note.classList.remove('in-tune');
    $('#tunerFreq').textContent = '-- Hz';
    $('#tunerCents').textContent = '-- cent';
    $('#tunerNeedle').style.left = '50%';
    return;
  }
  note.textContent = xmn(det.midi);
  note.classList.toggle('in-tune', Math.abs(det.cents) <= 5);
  $('#tunerFreq').textContent = `${det.freq.toFixed(1)} Hz`;
  $('#tunerCents').textContent = `${det.cents > 0 ? '+' : ''}${det.cents} cent`;
  $('#tunerNeedle').style.left = `${50 + Math.max(-50, Math.min(50, det.cents))}%`;
}

function renderTunerStrings() {
  $('#tunerStrings').innerHTML = S.tuning.map((m, i) =>
    `<button class="btn" data-ref="${m}" title="基準音を鳴らす">${S.tuning.length - i}弦 ${xmn(m)}</button>`).reverse().join('');
}
$('#tunerStrings').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ref]');
  if (b) playNote(Number(b.dataset.ref));
});

// ---------- 設定 ----------
const dlg = $('#settingsDlg');
$('#tuningSelect').innerHTML = TUNINGS.map((t) => `<option value="${t.id}">${t.name}</option>`).join('') + '<option value="custom">カスタム</option>';

function syncSettingsForm() {
  $('#tuningSelect').value = S.tuningId;
  $('#fretsSelect').value = String(S.frets);
  $('#colorSelect').value = S.color;
  $('#accSelect').value = S.acc;
  $('#tensionChk').checked = S.tension;
  $('#leftyChk').checked = S.lefty;
  $('#inlayChk').checked = S.inlays;
  $('#fretNumChk').checked = S.fretNums;
  $('#volRange').value = S.volume;
  $('#themeSelect').value = S.theme;
  renderTuningEdit();
}

function renderTuningEdit() {
  const n = S.tuning.length;
  $('#tuningEdit').innerHTML = S.tuning.map((m, s) =>
    `<span class="ts" title="${n - s}弦"><small>${n - s}</small><button type="button" data-tune="${s}" data-d="-1" aria-label="${n - s}弦を半音下げる">−</button><span>${xmn(m)}</span><button type="button" data-tune="${s}" data-d="1" aria-label="${n - s}弦を半音上げる">＋</button></span>`).join('') +
    `<span class="ts-count">${n}弦
      <button type="button" class="btn btn-ghost" data-strings="1"${n >= MAX_STRINGS ? ' disabled' : ''} title="低音側に弦を1本足す（4度下）">＋弦</button>
      <button type="button" class="btn btn-ghost" data-strings="-1"${n <= MIN_STRINGS ? ' disabled' : ''} title="一番低い弦を外す">−弦</button></span>`;
}

function matchTuning() {
  const match = TUNINGS.find((t) => t.notes.length === S.tuning.length && t.notes.every((n, i) => n === S.tuning[i]));
  S.tuningId = match ? match.id : 'custom';
  $('#tuningSelect').value = S.tuningId;
}

// チューニングが変わったら、弦数やフレット範囲に依存するものを整える
function tuningChanged() {
  if (quiz.active) stopQuiz(false);
  if (isListening()) setPitchMinFreq(pitchFloor());
  renderTunerStrings();
}

$('#settingsBtn').addEventListener('click', () => { syncSettingsForm(); dlg.showModal(); });
$('#tuningSelect').addEventListener('change', (e) => {
  const t = TUNINGS.find((x) => x.id === e.target.value);
  S.tuningId = e.target.value;
  if (t) S.tuning = t.notes.slice();
  tuningChanged();
  save(); renderTuningEdit(); renderAll();
});
$('#tuningEdit').addEventListener('click', (e) => {
  const sb = e.target.closest('[data-strings]');
  if (sb) {
    const d = Number(sb.dataset.strings);
    if (d > 0 && S.tuning.length < MAX_STRINGS) S.tuning.unshift(Math.max(TUNING_MIN, S.tuning[0] - 5));
    else if (d < 0 && S.tuning.length > MIN_STRINGS) S.tuning.shift();
    else return;
    matchTuning();
    if (d > 0) playNote(S.tuning[0]);
    tuningChanged();
    save(); renderTuningEdit(); renderAll();
    return;
  }
  const b = e.target.closest('[data-tune]');
  if (!b) return;
  const s = Number(b.dataset.tune);
  S.tuning[s] = Math.max(TUNING_MIN, Math.min(TUNING_MAX, S.tuning[s] + Number(b.dataset.d)));
  matchTuning();
  playNote(S.tuning[s]);
  tuningChanged();
  save(); renderTuningEdit(); renderAll();
});
$('#fretsSelect').addEventListener('change', (e) => { S.frets = Number(e.target.value); save(); renderAll(); });
$('#colorSelect').addEventListener('change', (e) => { S.color = e.target.value; save(); renderAll(); });
$('#accSelect').addEventListener('change', (e) => { S.acc = e.target.value; save(); renderAll(); renderAnswers(); renderTuningEdit(); });
$('#tensionChk').addEventListener('change', (e) => { S.tension = e.target.checked; save(); renderAll(); });
$('#leftyChk').addEventListener('change', (e) => { S.lefty = e.target.checked; save(); renderAll(); });
$('#inlayChk').addEventListener('change', (e) => { S.inlays = e.target.checked; save(); renderAll(); });
$('#fretNumChk').addEventListener('change', (e) => { S.fretNums = e.target.checked; save(); renderAll(); });
$('#themeSelect').addEventListener('change', (e) => { S.theme = e.target.value; save(); renderAll(); });
$('#volRange').addEventListener('input', (e) => { S.volume = Number(e.target.value); setVolume(S.volume); save(); });
$('#resetBtn').addEventListener('click', () => {
  const best = S.best;
  Object.assign(S, { ...DEFAULTS, tuning: DEFAULTS.tuning.slice(), best });
  focus.clear();
  tuningChanged();
  save(); syncSettingsForm(); renderAll();
  toast('初期設定に戻しました');
});

// ---------- キーボードショートカット ----------
document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea') || dlg.open) return;
  if (e.key === 'Escape') { focus.clear(); renderAll(); }
  else if (e.key === 'ArrowUp' && e.shiftKey) { e.preventDefault(); shiftRoot(1); }
  else if (e.key === 'ArrowDown' && e.shiftKey) { e.preventDefault(); shiftRoot(-1); }
  else if (e.key === ' ' && tab === 'explore') { e.preventDefault(); $('#playUpBtn').click(); }
});

// ---------- 起動 ----------
renderAll();
renderProgNow();
updateStats();
