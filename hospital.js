// 豐原醫院的公開資料：診間在哪一區、看診時段、檢查項目、官方網頁。
// 2026-12-26 從公開的看診進度、門診表和常見問答整理。
const HOSPITAL = {
  name: '豐原醫院',
  // rooms：看診進度上寫明位置的診間。maybe：只出現在門診表，位置是照號碼推測的。
  zones: [
    { name: 'A 區', floor: 1, rooms: '01 02 03 05 07 09 11', maybe: '08' },
    { name: 'B 區', floor: 1, rooms: '20 21 22 23 25 26 27 28 31 33 35 36 37 38' },
    { name: 'C 區', floor: 1, rooms: '50 51 56 57' },
    { name: 'D 區', floor: 1, rooms: '61' },
    { name: 'E 區', floor: 2, rooms: '72 75 76 77 79 81 85 86', maybe: '71 78 80 82' },
  ],
  // start 開始看診，latest 最晚報到，end 看診結束。
  shifts: {
    am: { name: '上午', start: '08:30', latest: '11:30', end: '12:00' },
    pm: { name: '下午', start: '14:00', latest: '17:00', end: '17:30' },
    night: { name: '晚上', start: '18:30', latest: '20:30', end: '21:00' },
  },
  // 前面的英文字母是 QR code 裡的代碼。用過就不要換，印出去的 QR code 才不會變成別的檢查。
  tests: { b: '抽血', u: '驗尿', x: 'X 光', e: '心電圖', s: '超音波', c: '電腦斷層', m: '核磁共振', d: '骨質密度', a: '乳房攝影', o: '其他檢查' },
  progress: 'https://web1.fyh.mohw.gov.tw/cmq/VisitProgressPage',
  // 病人掃了 QR code 會打開的公開網址。搬家的話改這裡，QR code 和日曆裡的連結就會跟著改。
  site: 'https://littledaydream.github.io/fyhmap/',
};

// 「3」「03」「３診」都是 03 診；「B2」這種不是診間號碼的照原樣留著。
function roomNo(text) {
  const room = String(text ?? '').normalize('NFKC').replace(/[第診\s]/g, '').toUpperCase();
  return /^\d+$/.test(room) ? room.padStart(2, '0') : room;
}

function zoneOf(room) {
  for (const { name, floor, rooms, maybe } of HOSPITAL.zones) {
    if (rooms.split(' ').includes(room)) return { name, floor, sure: true };
    if (maybe?.split(' ').includes(room)) return { name, floor, sure: false };
  }
  return null;
}

// 官方叫號頁可以直接指定診間。位置不確定的診間就開首頁，讓病人自己選。
function progressLink(room, shift) {
  const zone = zoneOf(room);
  if (!zone?.sure) return HOSPITAL.progress;
  const name = `${zone.floor}樓${zone.name.replace(' ', '')}${room}診`;
  return `${HOSPITAL.progress}?room=${encodeURIComponent(name)}&id=shift${shift}`;
}
