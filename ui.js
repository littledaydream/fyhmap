// 各頁共用的小工具：更新畫面、讀表單、台灣時間。
const $ = (id) => document.getElementById(id);
const put = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
// 內容沒變就不重畫，選單開著、正在打字、燈號在閃的時候才不會被打斷。
const drawn = {};
const draw = (id, html) => { if (drawn[id] !== html) $(id).innerHTML = drawn[id] = html; };
const fill = (id, value) => { if (document.activeElement !== $(id)) $(id).value = value ?? ''; };
const numberIn = (id) => { const digits = $(id).value.normalize('NFKC').replace(/\D/g, ''); return digits ? Number(digits) : null; };

// 一律用台灣時間。
const taipei = (now, style) => new Date(now).toLocaleString('sv-SE', { timeZone: 'Asia/Taipei', ...style });
const dayOf = (now) => taipei(now, { dateStyle: 'short' }), timeOf = (now) => taipei(now, { timeStyle: 'short' });
const shiftNow = (now) => Object.keys(HOSPITAL.shifts).find((id) => timeOf(now) < HOSPITAL.shifts[id].end) ?? 'am';

const chips = (box, names) => `<div class="chips">${names.map((name, i) => `<label class="chip"><input type="checkbox" id="${box}${i}" value="${name}"><span>${name}</span></label>`).join('')}</div>`;
const checked = (box) => [...$(box).querySelectorAll('input:checked')].map((input) => input.value);
const radios = (name, choices, first) => `<div class="chips">${choices.map(([value, label]) => `<label class="chip"><input type="radio" name="${name}" id="${name}-${value}" value="${value}" ${value === first ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div>`;
const radio = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
const shiftRadios = (name) => radios(name, Object.entries(HOSPITAL.shifts).map(([id, shift]) => [id, shift.name]), shiftNow(Date.now()));

// 存成檔案。在 Claude 裡要用它的下載功能。
async function saveFile(filename, type, data) {
  const downloads = await window.claude?.use?.('downloads');
  if (downloads) return downloads.save({ filename, data });
  const url = URL.createObjectURL(new Blob([data], { type }));
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000); // 手機會先問要不要下載
}

// 要按兩次才算數的按鈕。連點兩下只算一次。
function twice(button, question, action) {
  const label = button.dataset.label ?? button.textContent, calm = () => { delete button.dataset.label; button.textContent = label; };
  if (button.dataset.label) { if (Date.now() - button.dataset.since < 400) return; calm(); return action(); }
  button.dataset.label = label;
  button.dataset.since = Date.now();
  button.textContent = question;
  setTimeout(calm, 4000);
}
