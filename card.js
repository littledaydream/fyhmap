// QR code 的內容：護理人員請病人去哪裡。寫在網址的 # 後面，這一段不會送到任何伺服器。
// 例：go-1226-35-72a15-tbx-r ＝ 12/26 從 35 診出發，先抽血和照 X 光，再到 72 診（上午 15 號），有開藥。
// 只認得下面這些代碼，沒有自由填的文字：不會不小心寫進姓名，別人也塞不進奇怪的字。
const FLAGS = { g: 'reg', k: 'back', r: 'rx', w: 'liftOnly' }; // 先掛號、最後回原診間、有開藥、只搭電梯
const ROOM = /^(\d{1,3}|B\d)$/;

const monthDay = (day) => day.slice(5).replace('-', '');

// 月日換成離現在最近的那一天，跨年也不會錯。沒有這一天（0230）就是 null。
function nearestDay(text, now) {
  const year = new Date(now).getUTCFullYear(), dates = [-1, 0, 1].map((by) => new Date(Date.UTC(year + by, text.slice(0, 2) - 1, text.slice(2))));
  const day = dates.sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0].toISOString().slice(0, 10);
  return monthDay(day) === text ? day : null;
}

// card：day 哪一天用、from 從哪一診出發（空的是大門）、room 轉到哪一診、shift 時段、no 號碼、tests 先做的檢查、
// on 改天才看就寫那一天，另外是 FLAGS 裡的幾個開關。
function makeCode(card) {
  const { day, from, room, shift, no, on, tests = [] } = card, { tests: names } = HOSPITAL;
  return ['go', monthDay(day), from || '0',
    room ? `${room}${shift[0]}${no ?? ''}` : '',
    room && on ? `d${monthDay(on)}` : '',
    tests.length ? `t${Object.keys(names).filter((id) => tests.includes(names[id])).join('')}` : '',
    ...Object.keys(FLAGS).filter((id) => card[FLAGS[id]]),
  ].filter(Boolean).join('-');
}

// 看不懂就回傳 null。
function readCode(text, now) {
  const [go, day, from, ...parts] = text.split('-');
  if (go !== 'go' || !/^\d{4}$/.test(day ?? '') || !(from === '0' || ROOM.test(from ?? ''))) return null;
  const card = { day: nearestDay(day, now), from: from === '0' ? '' : roomNo(from), tests: [] };
  for (const part of parts) {
    const [, room, shift, no] = /^(\d{1,3}|B\d)([apn])(\d{0,3})$/.exec(part) ?? [], tests = [...part.slice(1)].map((id) => HOSPITAL.tests[id]);
    if (room) Object.assign(card, { room: roomNo(room), shift: Object.keys(HOSPITAL.shifts).find((id) => id[0] === shift), no: no ? Number(no) : null });
    else if (/^d\d{4}$/.test(part)) card.on = nearestDay(part.slice(1), now);
    else if (/^t./.test(part) && tests.every(Boolean)) card.tests = tests;
    else if (Object.keys(FLAGS).includes(part)) card[FLAGS[part]] = true;
    else return null;
  }
  const whole = card.day && card.on !== null && (card.room || !card.on) && (card.from || !card.back);
  return whole ? card : null;
}

const cardLink = (card) => `${HOSPITAL.site}#${makeCode(card)}`;
