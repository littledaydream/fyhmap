// 下次看診加入日曆：Google 用預填連結，iPhone 行事曆用 .ics 檔。booking 是 { date: '2027-01-22', time: '14:00', no, room }。
const utc = (date) => date.toISOString().replace(/[-:]|\.\d+/g, '');

function dayText({ date, time }) {
  const [, month, day] = date.split('-').map(Number), weekday = '日一二三四五六'[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return `${month} 月 ${day} 日 星期${weekday}${time ? ` ${time}` : ''}`;
}

// 日曆可能被同事或家人看到，所以標題和說明不寫科別和診間；link 是那天打開就會帶路的網址，代碼裡有診間號碼。台灣時間固定是 UTC+8，不受手機時區影響。
function calendarEvent({ date, time, no, room }, link = '') {
  const start = new Date(`${date}T${time}:00+08:00`);
  return {
    title: `${HOSPITAL.name}${room ? '看診' : '回診'}`,
    place: `衛生福利部${HOSPITAL.name}`,
    details: `${no ? `看診號 ${no} 號。` : ''}記得帶健保卡。${link && `\n到醫院再打開，會帶你去診間：${link}`}`,
    start: utc(start),
    end: utc(new Date(start.getTime() + 30 * 60000)),
  };
}

function googleLink(event) {
  const query = new URLSearchParams({
    action: 'TEMPLATE', text: event.title, dates: `${event.start}/${event.end}`,
    ctz: 'Asia/Taipei', details: event.details, location: event.place,
  });
  return `https://calendar.google.com/calendar/render?${query}`;
}

// .ics 規定每行最多 75 個位元組，中文一個字佔 3 個，超過要折行。
function foldLine(line) {
  const size = (text) => new TextEncoder().encode(text).length;
  const lines = [''];
  for (const char of line) {
    if (size(lines.at(-1) + char) > 75) lines.push(' ');
    lines[lines.length - 1] += char;
  }
  return lines.join('\r\n');
}

function icsFile(event, now = new Date()) {
  const escape = (text) => text.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//fyhmap//visit flow//ZH', 'BEGIN:VEVENT',
    `UID:${event.start}-followup@fyhmap.invalid`, `DTSTAMP:${utc(now)}`,
    `DTSTART:${event.start}`, `DTEND:${event.end}`,
    `SUMMARY:${escape(event.title)}`, `LOCATION:${escape(event.place)}`, `DESCRIPTION:${escape(event.details)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D', `DESCRIPTION:${escape(event.title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(foldLine).join('\r\n');
}
