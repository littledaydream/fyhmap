// 把網址變成 QR code。網址在 106 個字以內就夠用，所以只做版本 1 到 6、容錯等級 M。
// 每個版本：[放得下幾個位元組, 每一塊補幾個檢查碼, 分成幾塊]
const QR_SIZES = [[16, 10, 1], [28, 16, 1], [44, 26, 1], [64, 18, 2], [86, 24, 2], [108, 16, 4]];

// 檢查碼用的乘法表（GF(256)）。
const GF_EXP = [], GF_LOG = [];
for (let i = 0, x = 1; i < 255; i += 1) { GF_EXP[i] = x; GF_LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11d : 0); }
const gfTimes = (a, b) => (a && b ? GF_EXP[(GF_LOG[a] + GF_LOG[b]) % 255] : 0);

// 檢查碼（Reed–Solomon）：手機少看到幾格也能補回來。
function qrChecks(data, count) {
  let divisor = [1];
  for (let i = 0; i < count; i += 1) divisor = [...divisor, 0].map((value, j) => value ^ gfTimes(divisor[j - 1] ?? 0, GF_EXP[i]));
  const rest = [...data, ...Array(count).fill(0)];
  data.forEach((_, i) => { const lead = rest[i]; divisor.forEach((value, j) => { rest[i + j] ^= gfTimes(value, lead); }); });
  return rest.slice(data.length);
}

function qrWords(text) {
  const bytes = [...new TextEncoder().encode(text)], version = QR_SIZES.findIndex(([size]) => bytes.length <= size - 2) + 1;
  if (!version) throw new Error('網址太長，放不進 QR code');
  const [size, count, blocks] = QR_SIZES[version - 1], part = size / blocks;
  // 開頭是模式（4）和長度，接著是內容，剩下的位置照規定用 236、17 輪流補滿。
  const halves = [4, bytes.length >> 4, bytes.length & 15, ...bytes.flatMap((byte) => [byte >> 4, byte & 15]), 0];
  const data = Array.from({ length: size }, (_, i) => (i < bytes.length + 2 ? halves[2 * i] * 16 + halves[2 * i + 1] : [236, 17][(i - bytes.length) % 2]));
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * part, (i + 1) * part));
  const weave = (lists) => lists[0].flatMap((_, i) => lists.map((list) => list[i]));
  return { version, words: [...weave(parts), ...weave(parts.map((list) => qrChecks(list, count)))] };
}

const QR_MASKS = [
  (x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];

// 圖樣愈不容易看錯，分數愈低。
function qrPenalty(cells) {
  const lines = [cells, cells[0].map((_, x) => cells.map((row) => row[x]))].flatMap((rows) => rows.map((row) => row.map(Number).join('')));
  let score = 0;
  for (const line of lines) {
    for (const run of line.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
    score += 40 * (line.match(/(?=10111010000|00001011101)/g) ?? []).length;
  }
  for (let y = 1; y < cells.length; y += 1) for (let x = 1; x < cells.length; x += 1) if (new Set([cells[y][x], cells[y - 1][x], cells[y][x - 1], cells[y - 1][x - 1]]).size === 1) score += 3;
  const dark = cells.flat().filter(Boolean).length / cells.length ** 2;
  return score + 10 * Math.floor(Math.abs(dark * 20 - 10));
}

// 回傳一格一格的黑（true）白（false）。
function qrCells(text) {
  const { version, words } = qrWords(text), n = 17 + 4 * version, last = n - 1;
  const fixed = Array.from({ length: n }, () => Array(n).fill(null));
  const square = (cx, cy, radius, light) => {
    for (let y = Math.max(0, cy - radius); y <= Math.min(last, cy + radius); y += 1) for (let x = Math.max(0, cx - radius); x <= Math.min(last, cx + radius); x += 1) fixed[y][x] = !light.includes(Math.max(Math.abs(x - cx), Math.abs(y - cy)));
  };
  for (let i = 8; i < n - 8; i += 1) fixed[6][i] = fixed[i][6] = i % 2 === 0;
  for (const [x, y] of [[3, 3], [last - 3, 3], [3, last - 3]]) square(x, y, 4, [2, 4]); // 三個角的定位方塊
  if (version > 1) square(n - 7, n - 7, 2, [1]);

  // 容錯等級和用了哪一種圖樣，寫兩份在定位方塊旁邊。
  const label = (cells, mask) => {
    let rest = mask;
    for (let i = 0; i < 10; i += 1) rest = (rest << 1) ^ (rest & 512 ? 0x537 : 0);
    const bits = ((mask << 10) | rest) ^ 0x5412, bit = (i) => ((bits >> i) & 1) === 1;
    for (let i = 0; i < 15; i += 1) {
      const step = i < 6 ? i : i + 1;
      if (i < 8) { cells[step][8] = bit(i); cells[8][last - i] = bit(i); }
      else { cells[8][i === 8 ? 7 : 14 - i] = bit(i); cells[n - 15 + i][8] = bit(i); }
    }
    cells[n - 8][8] = true;
    return cells;
  };
  label(fixed, 0);

  // 內容從右下角開始，兩欄一組上上下下地填。
  const order = [];
  for (let right = last, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < n; i += 1) for (const x of [right, right - 1]) { const y = up ? last - i : i; if (fixed[y][x] === null) order.push([x, y]); }
  }
  const drawn = QR_MASKS.map((flips, mask) => {
    const cells = fixed.map((row) => [...row]);
    order.forEach(([x, y], i) => { cells[y][x] = (((words[i >> 3] ?? 0) >> (7 - (i & 7))) & 1) === (flips(x, y) === 0 ? 0 : 1); });
    return label(cells, mask);
  });
  return drawn.map((cells) => ({ cells, score: qrPenalty(cells) })).sort((a, b) => a.score - b.score)[0].cells;
}

// 四周要留四格白邊，手機才找得到。深色模式也一樣是白底黑字。
function qrSvg(text) {
  const cells = qrCells(text), size = cells.length + 8;
  const path = cells.map((row, y) => [...row.map((dark) => (dark ? 1 : 0)).join('').matchAll(/1+/g)].map(({ index, 0: run }) => `M${index + 4} ${y + 4}h${run.length}v1h-${run.length}z`).join('')).join('');
  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="QR code" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}
