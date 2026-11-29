// 音楽理論のデータと計算

export const NOTE_SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const NOTE_FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
export const NOTE_ASCII = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const INTERVAL_FLAT = ['1', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♭6', '6', '♭7', '7'];
export const INTERVAL_TENSION = ['1', '♭9', '9', '♯9', '3', '11', '♯11', '5', '♭13', '13', '♭7', '7'];

export function noteName(pc, useFlat) {
  return (useFlat ? NOTE_FLAT : NOTE_SHARP)[((pc % 12) + 12) % 12];
}

export function midiToName(midi, useFlat) {
  return noteName(midi, useFlat) + (Math.floor(midi / 12) - 1);
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidiFloat(freq) {
  return 69 + 12 * Math.log2(freq / 440);
}

// 度数表記。テンション表記はコードのとき、3度・5度・7度以外に使う
export function intervalName(iv, { tension = false } = {}) {
  return (tension ? INTERVAL_TENSION : INTERVAL_FLAT)[iv];
}

export const SCALES = [
  { id: 'chromatic', name: 'すべての音（クロマチック）', iv: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  { id: 'major', name: 'メジャースケール（アイオニアン）', iv: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'minor', name: 'ナチュラルマイナー（エオリアン）', iv: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'dorian', name: 'ドリアン', iv: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'phrygian', name: 'フリジアン', iv: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'lydian', name: 'リディアン', iv: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'mixolydian', name: 'ミクソリディアン', iv: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'locrian', name: 'ロクリアン', iv: [0, 1, 3, 5, 6, 8, 10] },
  { id: 'harmonic', name: 'ハーモニックマイナー', iv: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'melodic', name: 'メロディックマイナー', iv: [0, 2, 3, 5, 7, 9, 11] },
  { id: 'phrygdom', name: 'フリジアン・ドミナント', iv: [0, 1, 4, 5, 7, 8, 10] },
  { id: 'lyddom', name: 'リディアン・ドミナント', iv: [0, 2, 4, 6, 7, 9, 10] },
  { id: 'altered', name: 'オルタード', iv: [0, 1, 3, 4, 6, 8, 10] },
  { id: 'majpenta', name: 'メジャーペンタトニック', iv: [0, 2, 4, 7, 9] },
  { id: 'minpenta', name: 'マイナーペンタトニック', iv: [0, 3, 5, 7, 10] },
  { id: 'blues', name: 'ブルース', iv: [0, 3, 5, 6, 7, 10] },
  { id: 'wholetone', name: 'ホールトーン', iv: [0, 2, 4, 6, 8, 10] },
  { id: 'dim', name: 'ディミニッシュ（全半）', iv: [0, 2, 3, 5, 6, 8, 9, 11] },
  { id: 'combdim', name: 'コンビネーション・ディミニッシュ（半全）', iv: [0, 1, 3, 4, 6, 7, 9, 10] },
  { id: 'hirajoshi', name: '平調子', iv: [0, 2, 3, 7, 8] },
  { id: 'insen', name: '都節（陰音階）', iv: [0, 1, 5, 7, 8] },
  { id: 'ryukyu', name: '琉球音階', iv: [0, 4, 5, 7, 11] },
];

export const CHORDS = [
  { id: 'maj', name: 'メジャー', sym: '', iv: [0, 4, 7] },
  { id: 'min', name: 'マイナー', sym: 'm', iv: [0, 3, 7] },
  { id: 'dimtri', name: 'ディミニッシュ', sym: 'dim', iv: [0, 3, 6] },
  { id: 'aug', name: 'オーギュメント', sym: 'aug', iv: [0, 4, 8] },
  { id: 'sus2', name: 'サスツー', sym: 'sus2', iv: [0, 2, 7] },
  { id: 'sus4', name: 'サスフォー', sym: 'sus4', iv: [0, 5, 7] },
  { id: 'six', name: 'シックス', sym: '6', iv: [0, 4, 7, 9] },
  { id: 'm6', name: 'マイナーシックス', sym: 'm6', iv: [0, 3, 7, 9] },
  { id: 'add9', name: 'アドナインス', sym: 'add9', iv: [0, 2, 4, 7] },
  { id: 'maj7', name: 'メジャーセブンス', sym: 'M7', iv: [0, 4, 7, 11] },
  { id: 'dom7', name: 'セブンス', sym: '7', iv: [0, 4, 7, 10] },
  { id: 'm7', name: 'マイナーセブンス', sym: 'm7', iv: [0, 3, 7, 10] },
  { id: 'mM7', name: 'マイナーメジャーセブンス', sym: 'mM7', iv: [0, 3, 7, 11] },
  { id: 'm7b5', name: 'マイナーセブンス・フラットファイブ', sym: 'm7(♭5)', iv: [0, 3, 6, 10] },
  { id: 'dim7', name: 'ディミニッシュセブンス', sym: 'dim7', iv: [0, 3, 6, 9] },
  { id: '7sus4', name: 'セブンス・サスフォー', sym: '7sus4', iv: [0, 5, 7, 10] },
  { id: 'maj9', name: 'メジャーナインス', sym: 'M9', iv: [0, 2, 4, 7, 11] },
  { id: 'dom9', name: 'ナインス', sym: '9', iv: [0, 2, 4, 7, 10] },
  { id: 'm9', name: 'マイナーナインス', sym: 'm9', iv: [0, 2, 3, 7, 10] },
  { id: '7b9', name: 'セブンス・フラットナインス', sym: '7(♭9)', iv: [0, 1, 4, 7, 10] },
  { id: '7s9', name: 'セブンス・シャープナインス', sym: '7(♯9)', iv: [0, 3, 4, 7, 10] },
  { id: '7s11', name: 'セブンス・シャープイレブンス', sym: '7(♯11)', iv: [0, 4, 6, 7, 10] },
  { id: 'm11', name: 'マイナーイレブンス', sym: 'm11', iv: [0, 2, 3, 5, 7, 10] },
  { id: '7b13', name: 'セブンス・フラットサーティーンス', sym: '7(♭13)', iv: [0, 4, 7, 8, 10] },
  { id: 'dom13', name: 'サーティーンス', sym: '13', iv: [0, 2, 4, 7, 9, 10] },
];

// 弦は番号の大きい方から（例：6弦→1弦）。値はMIDIノート番号。最大10弦
export const TUNINGS = [
  { id: 'standard', name: 'レギュラー', notes: [40, 45, 50, 55, 59, 64] },
  { id: 'halfdown', name: '半音下げ', notes: [39, 44, 49, 54, 58, 63] },
  { id: 'wholedown', name: '全音下げ', notes: [38, 43, 48, 53, 57, 62] },
  { id: 'dropD', name: 'ドロップD', notes: [38, 45, 50, 55, 59, 64] },
  { id: 'dropC', name: 'ドロップC', notes: [36, 43, 48, 53, 57, 62] },
  { id: 'dadgad', name: 'DADGAD', notes: [38, 45, 50, 55, 57, 62] },
  { id: 'openG', name: 'オープンG', notes: [38, 43, 50, 55, 59, 62] },
  { id: 'openD', name: 'オープンD', notes: [38, 45, 50, 54, 57, 62] },
  { id: 'openE', name: 'オープンE', notes: [40, 47, 52, 56, 59, 64] },
  { id: 'allfourths', name: '全弦4度', notes: [40, 45, 50, 55, 60, 65] },
  { id: 'seven', name: '7弦（B）', notes: [35, 40, 45, 50, 55, 59, 64] },
  { id: 'sevenDropA', name: '7弦ドロップA', notes: [33, 40, 45, 50, 55, 59, 64] },
  { id: 'eight', name: '8弦（F♯）', notes: [30, 35, 40, 45, 50, 55, 59, 64] },
  { id: 'eightDropE', name: '8弦ドロップE', notes: [28, 35, 40, 45, 50, 55, 59, 64] },
  { id: 'nine', name: '9弦（C♯）', notes: [25, 30, 35, 40, 45, 50, 55, 59, 64] },
  { id: 'ten', name: '10弦（G♯・低音側に4度で拡張）', notes: [20, 25, 30, 35, 40, 45, 50, 55, 59, 64] },
  { id: 'tenYepes', name: '10弦クラシック（イエペス式）', notes: [42, 44, 46, 48, 40, 45, 50, 55, 59, 64] },
  { id: 'bass4', name: 'ベース4弦', notes: [28, 33, 38, 43] },
  { id: 'bass5', name: 'ベース5弦', notes: [23, 28, 33, 38, 43] },
  { id: 'bass6', name: 'ベース6弦', notes: [23, 28, 33, 38, 43, 48] },
  { id: 'ukulele', name: 'ウクレレ（Low-G）', notes: [55, 60, 64, 69] },
];

export const MAX_STRINGS = 10;
export const MIN_STRINGS = 3;
export const TUNING_MIN = 16; // E0付近まで
export const TUNING_MAX = 80;

export function findItem(kind, id) {
  const list = kind === 'chord' ? CHORDS : SCALES;
  return list.find((x) => x.id === id) || list[0];
}

// ダイアトニック・コード（メジャーキー）
export const DIATONIC = [
  { deg: 'I', iv: 0, chord: 'maj' },
  { deg: 'IIm', iv: 2, chord: 'min' },
  { deg: 'IIIm', iv: 4, chord: 'min' },
  { deg: 'IV', iv: 5, chord: 'maj' },
  { deg: 'V', iv: 7, chord: 'maj' },
  { deg: 'VIm', iv: 9, chord: 'min' },
  { deg: 'VIIdim', iv: 11, chord: 'dimtri' },
];

export const PROGRESSIONS = [
  { name: 'スリーコード（I-IV-V）', seq: [0, 3, 4] },
  { name: 'ツーファイブワン（IIm-V-I）', seq: [1, 4, 0] },
  { name: 'カノン進行', seq: [0, 4, 5, 2, 3, 0, 3, 4] },
  { name: '王道進行（IV-V-IIIm-VIm）', seq: [3, 4, 2, 5] },
  { name: '小室進行（VIm-IV-V-I）', seq: [5, 3, 4, 0] },
  { name: '50年代進行（I-VIm-IV-V）', seq: [0, 5, 3, 4] },
  { name: 'ポップス定番（I-V-VIm-IV）', seq: [0, 4, 5, 3] },
  { name: '循環（I-VIm-IIm-V）', seq: [0, 5, 1, 4] },
];
