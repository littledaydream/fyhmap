// 所有的圖都在這裡，回傳 SVG 字串：路口、電梯、樓梯、診間、櫃台、醫囑單、日曆、大門。
const esc = (value) => String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const poly = (points, fill, extra = '') => `<polygon points="${points.map((p) => p.join()).join(' ')}" fill="${fill}" ${extra}/>`;
const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const text = (x, y, size, fill, content, extra = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="middle" font-weight="700" ${extra}>${esc(content)}</text>`;

// 字寬大約幾個全形字；招牌上的字太長就縮小。
const wide = (content) => [...content].reduce((sum, char) => sum + (/[ -~]/.test(char) ? 0.56 : 1), 0);
const fitText = (x, y, size, width, fill, content) => text(x, y, Math.min(size, width / wide(content)).toFixed(1), fill, content);

const WALL = '#f6f6f4', STEEL = '#8b9095', DARK = '#17191c';
// 把顏色調淡，混進牆壁的白色。自己算，不用 color-mix()，舊手機的瀏覽器才畫得出來。
const channels = (hex) => (hex.length === 4 ? [...hex.slice(1)].map((char) => char + char) : hex.match(/\w\w/g)).map((pair) => parseInt(pair, 16));
const tint = (color, amount) => {
  const wall = channels(WALL);
  return `rgb(${channels(color).map((value, i) => Math.round((value * amount + wall[i] * (100 - amount)) / 100)).join()})`;
};

// 磨石子地板：固定亂數，每次畫出來都一樣。
const TERRAZZO = (() => {
  let seed = 7;
  const random = (max) => (seed = (seed * 16807) % 2147483647) % max;
  const chips = Array.from({ length: 46 }, (_, i) => {
    const x = random(120), y = random(60), r = 2 + random(5);
    const corners = [[-r, -r / 3], [-r / 4, -r / 1.6], [r, -r / 4], [r / 2, r / 1.7], [-r / 1.6, r / 2]];
    return poly(corners.map(([dx, dy]) => [(x + dx).toFixed(1), (y + dy).toFixed(1)]), ['#aeb2ad', '#e9eae7', '#989d97', '#bfb3a5', '#dfe1dd'][i % 5]);
  });
  return `<pattern id="floor" width="120" height="60" patternUnits="userSpaceOnUse">${rect(0, 0, 120, 60, '#cdd0cb')}${chips.join('')}</pattern>`;
})();

const frame = (body, label) => `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMin slice" role="img" aria-label="${esc(label)}"><defs>${TERRAZZO}
  <linearGradient id="steel" x2="1"><stop stop-color="#c9ced2"/><stop offset=".5" stop-color="#e8ebed"/><stop offset="1" stop-color="#b4babf"/></linearGradient>
  <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#7cc4ec"/><stop offset="1" stop-color="#e3f3fa"/></linearGradient></defs>${body}</svg>`;

// 七段顯示器，跟診間門口的叫號燈一樣。
function led(number, x, y, h, digits) {
  const w = h * 0.52, t = h * 0.13, gap = h * 0.2;
  const bar = (x1, y1, x2, y2) => {
    const [ux, uy] = x1 === x2 ? [0, t / 2] : [t / 2, 0], [vx, vy] = x1 === x2 ? [t / 2, 0] : [0, t / 2];
    return [[x1, y1], [x1 + ux + vx, y1 + uy + vy], [x2 - ux + vx, y2 - uy + vy], [x2, y2], [x2 - ux - vx, y2 - uy - vy], [x1 + ux - vx, y1 + uy - vy]];
  };
  const lit = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
  return [...String(number).padStart(digits, ' ')].map((digit, i) => {
    const l = x + i * (w + gap), r = l + w, m = y + h / 2, b = y + h;
    const segments = { a: bar(l, y, r, y), b: bar(r, y, r, m), c: bar(r, m, r, b), d: bar(l, b, r, b), e: bar(l, m, l, b), f: bar(l, y, l, m), g: bar(l, m, r, m) };
    return Object.entries(segments).map(([name, points]) => poly(points.map((p) => p.map((n) => n.toFixed(1))), digit !== ' ' && lit[digit].includes(name) ? '#ff4a36' : '#3a1613')).join('');
  }).join('');
}

/* 路口：攝影機在 2.55 公尺高往下看，地上的引導線自己就是箭頭 */
const at = (x, y, z) => [(200 + (330 * x) / z).toFixed(1), (-10 - (330 * (y - 2.55)) / z).toFixed(1)];
const onFloor = (points) => points.map(([x, z]) => at(x, 0, z));

const arc = (radius, from) => Array.from({ length: 13 }, (_, i) => [from * radius * Math.cos((i * Math.PI) / 12), 4.1 + radius * Math.sin((i * Math.PI) / 12)]);
const TAPE = {
  0: [[-0.45, 2], [-0.45, 4.7], [-1.15, 4.7], [0, 7.8], [1.15, 4.7], [0.45, 4.7], [0.45, 2]],
  45: [[-0.45, 2], [-0.45, 4.39], [0.39, 5.23], [-0.05, 5.7], [1.68, 6], [1.5, 4.12], [1.03, 4.59], [0.45, 4.01], [0.45, 2]],
  90: [[-0.45, 2], [-0.45, 4.85], [0.95, 4.85], [0.95, 5.6], [2.35, 4.4], [0.95, 3.45], [0.95, 3.95], [0.45, 3.95], [0.45, 2]],
  '-180': [[1.15, 2], ...arc(1.15, 1), [-1.15, 3.7], [-1.65, 3.7], [-0.75, 2.85], [0.1, 3.7], [-0.4, 3.7], ...arc(0.4, -1), [0.4, 2]],
};
const mirror = (points) => points.map(([x, z]) => [-x, z]);
TAPE['-45'] = mirror(TAPE[45]);
TAPE['-90'] = TAPE['-135'] = mirror(TAPE[90]);
TAPE[135] = TAPE[90];

// side 是往哪邊轉，name 是走到哪裡。不知道人面向哪裡時 side 是 null，只畫招牌，不畫箭頭。
function junction(side, color, ink, name) {
  const open = Math.abs(side) <= 45, left = side === -90 || side === -135, right = side === 90 || side === 135;
  const wall = (x, z1, z2, shade) => [[0, 3, tint('#000', shade)], [0, 1, tint(color, 30)], [0.9, 1.02, color]]
    .map(([low, high, fill]) => poly([at(x, low, z1), at(x, low, z2), at(x, high, z2), at(x, high, z1)], fill)).join('');
  const back = (x1, x2, z) => [[0, 3, WALL], [0, 1, tint(color, 24)], [0.9, 1, color]]
    .map(([low, high, fill]) => poly([at(x1, low, z), at(x2, low, z), at(x2, high, z), at(x1, high, z)], fill)).join('');
  return [
    rect(0, 0, 400, 300, 'url(#floor)'),
    open ? back(-1.7, 1.7, 15) : back(left ? -9 : -1.7, right ? 9 : 1.7, 6),
    wall(-1.7, 1.6, left ? 3 : open ? 15 : 6, 7),
    wall(1.7, 1.6, right ? 3 : open ? 15 : 6, 12),
    side === null ? '' : poly(onFloor(TAPE[side]), color, 'class="tape"'),
    rect(140, 0, 4, 14, STEEL), rect(256, 0, 4, 14, STEEL),
    rect(112, 13, 176, 42, color, 'rx="5"'), fitText(200, 42, 23, 160, ink, name),
  ].join('');
}

/* 正面看的牆：電梯、樓梯、診間、櫃台共用 */
const hall = (color) => rect(0, 0, 400, 232, WALL) + rect(0, 152, 400, 80, tint(color, 24)) + rect(0, 146, 400, 6, color) + rect(0, 232, 400, 68, 'url(#floor)') + rect(0, 232, 400, 5, '#00000018');
const tapeTo = (x, color) => poly([[x - 32, 300], [x - 24, 268], [x - 54, 268], [x, 238], [x + 54, 268], [x + 24, 268], [x + 32, 300]], color, 'class="tape"');
const FLAT_ARROW = [[-19, 52], [-19, -4], [-46, -4], [0, -52], [46, -4], [19, -4], [19, 52]];
const upDown = (x, y, size, up, color) => poly(FLAT_ARROW.map(([dx, dy]) => [x + dx * size, y + dy * size * (up ? 1 : -1)]), color);

function liftScene(move, color) {
  const { up } = move, flip = up ? 1 : -1;
  const button = (y, sign, on) => `<circle cx="318" cy="${y}" r="12" fill="${on ? color : '#eef0f1'}"/>` + poly([[312, y + 4 * sign], [318, y - 5 * sign], [324, y + 4 * sign]], on ? '#fff' : STEEL);
  return [
    hall(color),
    rect(112, 44, 176, 188, STEEL), rect(120, 52, 160, 180, 'url(#steel)'), rect(199, 52, 2, 180, '#6d7378'), upDown(200, 142, 1.15, up, color),
    rect(142, 6, 116, 32, DARK, 'rx="4"'), poly([[160, 22 + 7 * flip], [168, 22 - 7 * flip], [176, 22 + 7 * flip]], '#ff4a36'),
    text(214, 30, 21, '#ff4a36', floorName(move.floor)),
    rect(301, 96, 34, 68, '#d3d7da', 'rx="7"'), button(114, 1, up), button(146, -1, !up),
    tapeTo(200, color),
  ].join('');
}

// 樓梯和手扶梯：正面看的一階一階，往上走。
function stairsScene(move, color, ink) {
  const steps = Array.from({ length: 9 }, (_, i) => {
    const half = 96 - i * 5, y = 232 - (i + 1) * 17;
    return rect(200 - half, y, half * 2, 17, i % 2 ? '#b9bfc3' : '#c9ced1') + rect(200 - half, y, half * 2, 5, '#eef0f1');
  });
  const rail = (side) => poly([[200 + side * 100, 232], [200 + side * 114, 232], [200 + side * 66, 62], [200 + side * 54, 62]], move.by === '手扶梯' ? DARK : '#9a7b5c');
  return [
    hall(color), rect(78, 58, 244, 174, '#e2e4e2'), rect(140, 58, 120, 22, '#cfd3d1'), steps.join(''), rail(-1), rail(1),
    upDown(200, 160, 0.9, move.up, color),
    rect(112, 10, 176, 40, color, 'rx="5"'), fitText(200, 38, 23, 160, ink, `${move.by} ${move.up ? '↑' : '↓'} ${floorName(move.floor)}`),
    tapeTo(200, color),
  ].join('');
}

// 診間或檢查室的門。number 是叫號燈的數字，null 就不畫燈。
function doorScene(color, ink, name, number = null, open = false) {
  const chair = (x) => rect(x, 160, 40, 36, color, 'rx="7"') + rect(x - 2, 196, 44, 9, color, 'rx="4"') + rect(x + 4, 205, 4, 27, STEEL) + rect(x + 32, 205, 4, 27, STEEL);
  const digits = Math.max(2, String(number).length), h = digits > 2 ? 52 : 62, width = h * (0.52 * digits + 0.2 * (digits - 1));
  return [
    hall(color),
    rect(244, 58, 116, 174, STEEL), open ? rect(252, 66, 100, 166, '#fff4d6') + poly([[252, 66], [274, 78], [274, 240], [252, 232]], '#d9d4c8')
      : rect(252, 66, 100, 166, '#ece8df') + rect(270, 86, 20, 62, '#a9c3cf', 'rx="3"') + rect(332, 148, 7, 26, STEEL, 'rx="3"'),
    rect(244, 10, 116, 40, color, 'rx="5"'), fitText(302, 38, 24, 104, ink, name),
    number === null ? '' : `<g ${open ? 'class="blink"' : ''}>${rect(48, 34, 152, 94, STEEL, 'rx="7"')}${rect(53, 39, 142, 84, '#1b0d0c', 'rx="4"')}${led(number, 124 - width / 2, 81 - h / 2, h, digits)}</g>`,
    chair(40), chair(90), chair(140), rect(36, 203, 148, 5, STEEL),
    tapeTo(302, color),
  ].join('');
}

function counterScene(color, ink, name) {
  const clerk = (x) => `<circle cx="${x}" cy="98" r="15" fill="#e2b48f"/><path d="M${x - 15} 97a15 15 0 0 1 30 0c-9-1-13-5-17-9-3 4-7 8-13 9z" fill="#2d2622"/><path d="M${x - 30} 150c0-22 12-33 30-33s30 11 30 33z" fill="#fff"/>`;
  return [
    hall(color),
    rect(36, 58, 328, 96, '#dbe8ec'), clerk(90), clerk(200), clerk(310),
    poly([[60, 58], [92, 58], [62, 154], [36, 154], [36, 136]], '#ffffff66'),
    rect(143, 58, 5, 96, STEEL), rect(252, 58, 5, 96, STEEL),
    rect(26, 14, 348, 44, color, 'rx="5"'), fitText(200, 45, 26, 320, ink, name),
    rect(26, 150, 348, 12, '#fff'), rect(36, 162, 328, 70, tint(color, 60)), rect(36, 162, 328, 6, '#00000022'),
    tapeTo(200, color),
  ].join('');
}

// 夾在板子上的醫囑單。
const ordersScene = (color) => {
  const line = (y, width) => rect(134, y, 24, 24, '#fff', `rx="4" stroke="${color}" stroke-width="4"`) + rect(172, y + 7, width, 10, '#c9cdcf', 'rx="5"');
  return [
    hall(color), poly([[112, 30], [296, 30], [304, 292], [120, 292]], '#00000022'),
    rect(100, 18, 200, 268, '#8a6242', 'rx="10"'), rect(112, 38, 176, 238, '#fff'), rect(160, 8, 80, 34, STEEL, 'rx="7"'), rect(172, 14, 56, 10, '#c9ced2', 'rx="5"'),
    text(200, 78, 24, DARK, '醫師交代'), line(98, 88), line(140, 66), line(182, 96), line(224, 54),
    `<path d="M138 110l7 8 14-18M138 194l7 8 14-18" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join('');
};

// 牆上的手撕日曆，翻到回診那一天；還沒選日期就是空白的一頁。
const calendarScene = (color, ink, date) => {
  const [year, month, day] = date ? date.split('-').map(Number) : [];
  return [
    hall(color),
    poly([[126, 34], [292, 34], [304, 270], [138, 270]], '#00000026'),
    rect(116, 22, 168, 240, '#fff', 'rx="4"'), rect(116, 22, 168, 44, color, 'rx="4"'),
    `<circle cx="146" cy="30" r="4" fill="${DARK}"/><circle cx="254" cy="30" r="4" fill="${DARK}"/>`,
    text(200, 54, 21, ink, date ? `${year} 年 ${month} 月` : '下次回診'), text(200, 180, 128, date ? DARK : '#c9cdcf', date ? day : '?'),
    text(200, 220, 27, DARK, date ? dayText({ date }).split(' ').at(-1) : '哪一天？'),
    poly([[284, 232], [284, 262], [250, 262]], '#d8d9d6'), poly([[284, 232], [250, 262], [256, 236]], '#f1f1ee'),
  ].join('');
};

const gateScene = (color) => {
  const tree = (x, s) => rect(x - 4 * s, 150, 8 * s, 82, '#7a5a42') + `<circle cx="${x}" cy="${140 - 14 * s}" r="${30 * s}" fill="#3f8f4f"/><circle cx="${x - 9 * s}" cy="${134 - 20 * s}" r="${17 * s}" fill="#5cab63"/>`;
  return [
    rect(0, 0, 400, 232, 'url(#sky)'), '<circle cx="300" cy="52" r="24" fill="#fff6c9"/>', rect(0, 206, 400, 26, '#b9c4b4'),
    tree(128, 1), tree(262, 1.25), tree(196, 0.7),
    rect(0, 0, 58, 232, 'url(#steel)', 'opacity=".9"'), rect(342, 0, 58, 232, 'url(#steel)', 'opacity=".9"'),
    rect(56, 0, 6, 232, STEEL), rect(338, 0, 6, 232, STEEL),
    rect(0, 0, 400, 44, color), text(200, 31, 24, '#1d1600', '大門'),
    rect(0, 232, 400, 68, 'url(#floor)'), tapeTo(200, color),
  ].join('');
};

// 現場照片，箭頭像貼在前面的地上。照片什麼顏色都有，箭頭加白邊才看得清楚。沒有 move 就只放照片。
function photoScene(src, label, move, color) {
  const points = move ? TAPE[move.side].map(([x, z]) => [(200 + (285 * x) / z).toFixed(1), (85 + 580 / z).toFixed(1)]) : [];
  return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(label)}"><image href="${esc(src)}" width="400" height="300" preserveAspectRatio="xMidYMid slice"/>${
    move ? poly(points, color, 'stroke="#fff" stroke-width="12" stroke-linejoin="round" paint-order="stroke"') : ''}</svg>`;
}

// w 是 view() 的結果。pictureOf 給照片的網址，有照片就用照片，沒有才畫插圖。
function scene(w, v, map, pictureOf) {
  const { color, ink, step, booking } = w, move = w.moves[0];
  if (w.phase === 'ask') return frame(ordersScene(color), '醫師交代的單子');
  if (w.phase === 'book') return frame(calendarScene(color, ink, booking.date), booking.date ? `日曆，${dayText(booking)}` : '日曆，還沒選日期');
  if (w.phase === 'end') return frame(gateScene(color), '醫院大門');
  if (w.photo) return photoScene(pictureOf(w.photo), `現場照片，${w.big}，${w.detail}`, move, color);
  if (move) {
    const drawn = move.by === '電梯' ? liftScene(move, color) : move.by ? stairsScene(move, color, ink) : junction(move.side, color, ink, sayName(map.places[move.to]));
    return frame(drawn, `${w.big}，${w.detail}`);
  }
  if (step.kind === 'pay' || step.kind === 'reg') return frame(counterScene(color, ink, '批掛櫃台'), '批掛櫃台');
  if (step.kind === 'rx') return frame(counterScene(color, ink, '門診藥局'), '門診藥局');
  if (step.kind === 'test') return frame(doorScene(color, ink, step.name), step.name);
  const number = step.kind === 'visit' && v.call ? v.call.no : null, room = roomOf(v, step);
  return frame(doorScene(color, ink, `${room} 診`, number, w.phase === 'called'), `${room} 診${number === null ? '' : `，叫到 ${number} 號`}`);
}
