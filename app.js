// 把看診流程和路線紀錄接到畫面上。護理人員的頁面在 desk.js。
'use strict';
{
  const TESTS = Object.values(HOSPITAL.tests).filter((name) => name !== '其他檢查');
  const dayFor = (shift, now) => dayOf(timeOf(now) < HOSPITAL.shifts[shift].end ? now : now + 86400000); // 今天的已經結束就是明天

  let map = merge(ROUTES, load('routes') ?? noMap()), visit = load('visit'), past = load('past') ?? []; // past：前幾步的樣子，按錯可以回去
  let { rec = null, log = [] } = load('record') ?? {};
  // demo：範例或護理人員試走，不存進手機。notice：最上面的一句話。savedAs：路線存到哪裡了。copied：複製走的那一份。
  let demo = null, editing = false, savedAs = 'local', copied = null, notice = '', riding = false, trip = {}, push = () => {};
  // 照片。pictures：這支手機拍的，{ 編號: data: 網址 }。loose：還沒存進手機的。stuck：手機不給存。broken：載不到的。
  let pictures = {}, stuck = false;
  const loose = new Set(), broken = new Set(), warmed = {}, canShoot = !window.claude; // 在 Claude 裡沒有地方放照片，要用公開網址拍
  const pictureOf = (id) => pictures[id] ?? (ROUTES.photos?.[id] && !broken.has(id) ? `photos/${id}.jpg` : null);
  const visible = (map) => ({ ...map, photos: Object.fromEntries(Object.entries(map.photos ?? {}).filter(([id]) => pictureOf(id))) });
  // 先載好，走到沒有訊號的地方也看得到。這次沒載到的，下次更新畫面再試。
  function warm(src) {
    if (src.startsWith('data:') || warmed[src]) return;
    warmed[src] = Object.assign(new Image(), { onerror: () => delete warmed[src], src });
  }
  if (visit && visit.day < dayOf(Date.now())) { save('visit', visit = null); save('past', null); past = []; }

  const world = () => demo ?? { map, visit, past };
  function setVisit(next) {
    if (demo) demo = next ? { ...demo, visit: next } : null;
    else save('visit', visit = next);
    renderVisit();
  }

  const options = (places) => places.map((place) => `<option value="${place.id}">${esc(placeLabel(place))}</option>`).join('');

  /* ---------- 看診 ---------- */

  const paint = (color, ink) => { document.documentElement.style.setProperty('--z', color); document.documentElement.style.setProperty('--zi', ink); };

  function renderStart() {
    const room = roomNo($('room').value), zone = zoneOf(room), where = zone && `${floorName(zone.floor)} ${zone.name}`;
    paint(...LOOKS.visit);
    put('roomHint', !room ? '看掛號單上的診間號碼。' : !zone ? '這間的位置沒有資料，以掛號單為準。' : zone.sure ? `在 ${where}。` : `可能在 ${where}，以掛號單為準。`);
    draw('startScene', frame(doorScene(...LOOKS.visit, room ? `${room} 診` : '幾診？'), '診間門口'));
  }

  function renderCalls(v, now) {
    const seen = v.call && `${timeOf(v.call.at)} 看的`, made = Boolean(demo && !demo.name);
    // 攤開的時候直接放官網的叫號頁，它自己每 2 分鐘更新；收起來就拿掉，不在背後一直連官網。在 Claude 裡不能放別的網站，只給連結。
    const live = !made && !window.claude && $('calls').open && !$('calls').hidden;
    fill('call', v.call?.no);
    fill('mineNow', v.mine);
    put('callNow', String(v.call?.no ?? '–'));
    put('mineShow', String(v.mine ?? '–'));
    put('callMore', !v.call ? (made ? '填叫號' : '看叫號') : isStale(v, now) ? '再看一次' : '更新');
    $('callMore').classList.toggle('stale', isStale(v, now));
    put('callNote', !v.call ? (live ? '把紅字的目前看診號填進來，就知道前面還有幾位。' : `看診間門口的燈號，${made ? '' : '或打開官方叫號頁，'}把號碼填進來。`) : isStale(v, now) ? `${seen}，已經 ${minutesSince(v, now)} 分鐘，再看一次。` : `${seen}。`);
    $('callNote').classList.toggle('stale', isStale(v, now));
    const link = progressLink(v.room, v.shift);
    $('official').href = $('officialTab').href = link;
    $('live').hidden = !live;
    draw('liveBox', live ? `<p>官網載入中…</p><iframe src="${esc(link)}" title="官方叫號頁" sandbox="allow-scripts allow-same-origin allow-forms"></iframe>` : '');
    put('officialNote', zoneOf(v.room)?.sure ? `先確認寫的是 ${v.room} 診。這間還沒開診時，它會顯示別間的號碼。` : `選${HOSPITAL.shifts[v.shift].name}和 ${v.room} 診。`);
    $('official').hidden = made || !window.claude;
    $('officialNote').hidden = made || !(live || window.claude);
  }

  function planItem(v, map, s, current) {
    const status = s.done ? 'done' : s.id === current ? 'current' : 'todo', note = { done: '完成', current: '現在', todo: '' }[status];
    const tools = editing && !s.done && s.kind !== 'home'
      ? `<span class="tools"><button type="button" data-move="-1" data-step="${s.id}" aria-label="${esc(s.name)}往前移">↑</button><button type="button" data-move="1" data-step="${s.id}" aria-label="${esc(s.name)}往後移">↓</button><button type="button" data-drop="${s.id}" aria-label="拿掉${esc(s.name)}">✕</button></span>` : note && `<em>${note}</em>`;
    return `<li class="${status}" style="--c:${LOOKS[s.kind][0]}" ${status === 'current' ? 'aria-current="step"' : ''}><strong>${esc(s.name)}</strong><span>${esc(placeText(map, v, s) || (s.kind === 'test' ? '地點看檢查單' : ''))}</span>${tools}</li>`;
  }

  function renderVisit() {
    const { visit: v } = world(), map = visible(world().map), now = Date.now();
    $('demoBar').hidden = !demo;
    put('demoName', demo?.name ?? '範例，內容都是虛構的');
    $('notice').hidden = !notice || Boolean(demo);
    put('noticeText', notice);
    $('start').hidden = Boolean(v);
    $('run').hidden = !v;
    draw(v ? 'startScene' : 'scene', ''); // 兩張圖共用花紋的編號，只能留一張
    if (!v) return renderStart();

    const w = view(v, map, now), place = map.places[v.at];
    paint(w.color, w.ink);
    put('dept', `${v.room} 診，${HOSPITAL.shifts[v.shift].name}`);
    $('calls').hidden = !waiting(v, 'visit');
    renderCalls(v, now);
    put('title', w.title);
    put('place', w.place);
    put('why', w.why);
    draw('scene', scene(w, v, map, pictureOf));
    $('scene').classList.toggle('shot', Boolean(w.photo));
    $('ahead').hidden = !w.ahead;
    draw('aheadShot', w.ahead ? photoScene(pictureOf(w.ahead), '到了會看到的照片') : '');
    for (const id of w.album ?? []) warm(pictureOf(id));

    $('move').hidden = !w.big;
    put('big', w.big);
    $('big').classList.toggle('dates', w.phase === 'end');
    put('detail', w.detail);
    $('act').hidden = !w.act;
    put('act', w.act);
    draw('then', w.then.map(({ label, detail }) => `<li><b>${esc(label)}</b> ${esc(detail)}</li>`).join(''));
    $('skip').hidden = w.moves.length < 2;
    if (w.moves.length > 1) put('skip', spaced(`我已經到${w.goal}了`));
    $('rxBox').hidden = w.step?.kind !== 'rx';
    fill('rxMine', v.rxMine);
    $('whereBox').hidden = w.phase !== 'go' || !Object.keys(map.places).length;
    draw('where', `<option value="">不確定</option>${options(placesInOrder(map).filter((p) => !isCorner(p) || p.id === v.at))}`);
    $('where').value = place ? v.at : '';
    $('noRoute').hidden = !w.gap;
    put('gap', w.gap ?? '');
    $('goRecord').hidden = !w.unrecorded || Boolean(demo) || !opened.includes('record');

    $('back').hidden = !world().past.length;

    $('orders').hidden = w.phase !== 'ask';
    $('book').hidden = w.phase !== 'book';
    const { date, time, no } = w.booking ?? {}, ready = Boolean(date && time);
    fill('nextDate', date);
    fill('nextTime', time);
    fill('nextNo', no);
    $('nextDate').min = dayOf(now);
    if (ready) $('google').href = googleLink(eventOf(w.booking)); else $('google').removeAttribute('href');
    $('ics').disabled = !ready;
    put('calendarNote', w.booking?.room ? '日曆上只寫去豐原醫院，但裡面的連結打開會看到診間。' : '日曆上只寫去豐原醫院，不寫科別和診間。');
    put('booked', ready ? '好了，下一步' : '先跳過');

    draw('plan', v.steps.map((s) => planItem(v, map, s, w.step?.id)).join(''));
    $('edit').setAttribute('aria-pressed', editing);
    put('edit', editing ? '改好了' : '改順序');
    $('addStep').hidden = !editing;
  }

  // 在診間外面等的時候，叫號是最重要的事，直接攤開。
  function openCalls() {
    const { map, visit: v } = world(), w = v && view(v, map, Date.now());
    $('calls').open = w?.step?.kind === 'visit' && w.phase !== 'go';
  }

  const chosen = (box) => [...checked(box), ...$(`${box}Other`).value.split(/[、,，]/).map((name) => name.trim()).filter(Boolean)];
  const testChips = (box) => `${chips(box, TESTS)}<input id="${box}Other" placeholder="其他檢查，用頓號隔開" aria-label="其他檢查" maxlength="40">`;

  // 護理人員排的下次看診，日曆裡放一個那天打開就會帶路的連結。
  const eventOf = (booking) => calendarEvent(booking, booking.room
    ? cardLink({ day: booking.date, from: '', room: booking.room, shift: Object.keys(HOSPITAL.shifts).find((id) => booking.time < HOSPITAL.shifts[id].end) ?? 'night', no: booking.no }) : '');

  function startTidy() {
    $('reviewBox').hidden = !chosen('after').length;
    const later = !$('reviewBox').hidden && $('review').checked;
    for (const row of document.querySelectorAll('[data-later]')) row.hidden = later; // 看完結果才知道有沒有藥、要不要回診
  }

  // 病人做的每一步都先留一份舊的。keepPast 換掉整份紀錄，範例的不存進手機。
  function keepPast(list) {
    if (demo) demo = { ...demo, past: list };
    else save('past', past = list);
  }
  function step(next) {
    const { visit: v, past: list } = world();
    keepPast(v ? [...list, v].slice(-30) : []);
    notice = '';
    setVisit(next);
  }

  // 換了一步就把標題帶回畫面。同一步裡往下走，至少讓整張圖都看得到。
  function show(update) {
    const before = $('title').textContent;
    update();
    openCalls();
    if ($('title').textContent !== before) document.querySelector('.phone').scrollIntoView({ block: 'start' });
    else if ($('scene').getBoundingClientRect().top < 0) $('scene').scrollIntoView({ block: 'start' });
  }
  const change = (next) => show(() => step(next));

  // 回上一步只還原流程和位置，後來填的叫號、領藥號、回診時間都留著。換過診間的話，號碼是別診的，不能留。
  function goBack() {
    const { visit: { room, call, mine, rxMine, booked }, past: list } = world(), before = list.at(-1);
    if (!before) return;
    keepPast(list.slice(0, -1));
    notice = '';
    show(() => setVisit({ ...before, rxMine, booked, ...(before.room === room ? { call, mine } : {}) }));
  }

  /* 掃了 QR code */
  function scanned() {
    const code = location.hash.slice(1), now = Date.now(), today = dayOf(now);
    if (!code.startsWith('go-')) return;
    history.replaceState(null, '', '#visit'); // 重新整理時才不會又算一次
    const card = readCode(code, now);
    demo = null;
    if (!card) notice = '這張 QR code 讀不出來。請護理人員重做一張，或自己填診間。';
    else if (card.day > today) notice = `這張 QR code 是 ${dayText({ date: card.day })}用的，那天再打開就會帶路。`;
    else if (card.day < today) notice = `這張 QR code 是 ${dayText({ date: card.day })}的，已經過期了。請護理人員重做一張。`;
    else if (visit?.codes?.includes(code)) notice = '這張已經掃過了，接著走就可以。';
    else {
      step({ ...follow(visit, card, map, placesInOrder(map)[0]?.id ?? null), codes: [...(visit?.codes ?? []), code] });
      notice = `${card.from ? `${card.from} 診` : '醫院人員'}幫你排好了，照著走就可以。`;
    }
    showTab();
    renderVisit();
    openCalls();
  }

  async function saveCalendar() {
    const file = icsFile(eventOf(view(world().visit, world().map, Date.now()).booking));
    put('icsNote', '準備檔案中…');
    try {
      await saveFile('followup.ics', 'text/calendar', file);
      put('icsNote', '打開行程後，按「加入行事曆」。');
    } catch {
      put('icsNote', '沒有存成功，請改用 Google 日曆。');
    }
  }

  $('shifts').insertAdjacentHTML('beforeend', shiftRadios('shift'));
  $('before').insertAdjacentHTML('beforeend', testChips('before'));
  $('after').insertAdjacentHTML('beforeend', testChips('after'));
  $('testNames').innerHTML = TESTS.map((name) => `<option value="${name}">`).join('');

  $('start').addEventListener('input', renderStart);
  $('start').addEventListener('submit', (e) => {
    e.preventDefault();
    const shift = radio('shift'), form = { room: roomNo($('room').value), mine: numberIn('mine'), shift, day: dayFor(shift, Date.now()), tests: chosen('before'), liftOnly: $('liftOnly').checked };
    step(startVisit(form, placesInOrder(map)[0]?.id ?? null));
    e.target.reset();
    $('more').open = false;
    scrollTo(0, 0);
  });
  $('tryDemo').addEventListener('click', () => {
    const now = Date.now(), shift = shiftNow(now), places = sampleMap();
    demo = { map: places, visit: sampleVisit(places, dayFor(shift, now), shift, now), past: [] };
    renderVisit();
    openCalls();
    scrollTo(0, 0);
  });
  $('endDemo').addEventListener('click', () => {
    if (demo.name) location.hash = '#desk';
    demo = null;
    renderVisit();
  });
  // 照片載不到，改畫插圖。網路回來了再試。
  for (const id of ['scene', 'aheadShot']) $(id).addEventListener('error', (e) => { broken.add(/photos\/(\w+)/.exec(e.target.getAttribute('href'))?.[1]); renderVisit(); }, true);
  addEventListener('online', () => { broken.clear(); renderVisit(); });
  $('noticeOk').addEventListener('click', () => { notice = ''; renderVisit(); });

  $('act').addEventListener('click', () => {
    const { map, visit: v } = world(), now = Date.now(), w = view(v, map, now);
    change(w.phase !== 'go' ? finish(v, map, now) : w.moves.length ? walked(v, w.moves[0]) : reached(v, map, now));
  });
  $('skip').addEventListener('click', () => {
    const { map, visit: v } = world();
    change(walked(v, view(v, map, Date.now()).moves.at(-1)));
  });
  $('back').addEventListener('click', goBack);
  $('where').addEventListener('change', (e) => change(standAt(world().visit, world().map, e.target.value || null)));

  $('call').addEventListener('input', () => setVisit(setCall(world().visit, numberIn('call'), Date.now())));
  $('mineNow').addEventListener('input', () => setVisit({ ...world().visit, mine: numberIn('mineNow') }));
  $('rxMine').addEventListener('input', () => setVisit({ ...world().visit, rxMine: numberIn('rxMine') ?? '' }));
  $('calls').addEventListener('click', (e) => {
    const by = Number(e.target.dataset.call), { visit: v } = world();
    if (by) setVisit(setCall(v, Math.max(0, (v.call?.no ?? 0) + by), Date.now()));
  });

  $('calls').addEventListener('toggle', renderVisit);
  $('liveBox').addEventListener('load', (e) => e.target.previousElementSibling?.remove(), true); // 官網出來了，把「載入中」拿掉

  $('orders').addEventListener('input', startTidy);
  $('orders').addEventListener('submit', (e) => {
    e.preventDefault();
    const tests = chosen('after');
    change(orders(world().visit, { tests, review: tests.length > 0 && $('review').checked, rx: $('rx').checked, next: $('follow').checked }));
    e.target.reset();
    startTidy();
  });

  $('book').addEventListener('input', () => {
    const { map, visit: v } = world();
    setVisit(book(v, currentStep(v, map, Date.now()), { date: $('nextDate').value, time: $('nextTime').value, no: numberIn('nextNo') ?? '' }));
  });
  $('book').addEventListener('submit', (e) => { e.preventDefault(); const { map, visit: v } = world(); change(finish(v, map, Date.now())); });
  $('ics').addEventListener('click', saveCalendar);

  $('edit').addEventListener('click', () => { editing = !editing; renderVisit(); });
  $('plan').addEventListener('click', (e) => {
    const { move, step: id, drop } = e.target.dataset, { visit: v } = world();
    if (move) step(moveStep(v, id, Number(move)));
    if (drop) step(dropStep(v, drop));
  });
  $('addStep').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('addName').value.trim();
    if (name) step(addTest(world().visit, name));
    e.target.reset();
  });
  $('clear').addEventListener('click', (e) => twice(e.target, '真的要清掉？再按一次', () => { editing = false; keepPast([]); setVisit(null); scrollTo(0, 0); }));

  /* ---------- 記路線 ---------- */

  const FLOORS = [-2, -1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const PAD = [-45, 0, 45, -90, null, 90, 'ride', -180, 'undo'];
  const ENTRANCE = { 電梯: '電梯口', 手扶梯: '手扶梯口', 樓梯: '樓梯口' };
  const WANTED = ['批掛櫃台', '藥局', '抽血', 'X 光', '心電圖', ...HOSPITAL.zones.map((zone) => zone.name)]; // 病人一定會去的
  const COMMON = ['服務台', '電梯口', '手扶梯口', '樓梯口', '轉角', '自助繳費機', '超音波', '廁所', '便利商店'];
  const has = (name) => Object.values(map.places).some((place) => mentions(place.name, name));
  const named = (name, floor) => placesInOrder(map).find((place) => place.floor === floor && plain(place.name) === plain(name));

  const shotCount = () => Object.keys(map.photos).filter((id) => pictures[id]).length;
  const amount = () => `${Object.keys(map.ways).length} 段路${shotCount() ? `、${shotCount()} 張照片` : ''}`;
  function keep() {
    if (rec?.at && !map.places[rec.at]) rec = null;
    const lost = Object.keys(pictures).filter((id) => !map.photos[id]); // 重拍、復原、刪掉的
    for (const id of lost) delete pictures[id];
    if (lost.length) shelf.drop(lost).catch(() => {});
    save('routes', map);
    save('record', { rec, log: log.slice(-40), t: Date.now() });
    push();
    renderVisit();
    renderRecord();
  }
  function record(result) {
    log.push({ rec, added: result.added });
    ({ map, rec } = result);
    riding = false;
    keep();
    scrollTo(0, 0); // 下一個問題寫在最上面
  }
  function undo() {
    const last = log.pop();
    if (!last) return;
    map = discard(map, last.added);
    rec = last.rec;
    riding = false;
    keep();
    scrollTo(0, 0);
  }

  // 每個方向的按鈕寫上那一邊已經記過的地點，方向對不對一看就知道。
  function padButton(side) {
    if (side === null) return `<div class="you" aria-hidden="true"><svg viewBox="-20 -20 40 40"><circle r="15"/><path d="M0 -9 7 6H-7Z"/></svg>你</div>`;
    if (side === 'undo') return `<button type="button" data-pad="undo" ${log.length ? '' : 'disabled'}>上一步</button>`;
    if (side === 'ride') return rec.ask ? '<span></span>' : '<button type="button" data-pad="ride">上下樓</button>';
    const near = rec.heading === null ? null : exits(map, rec.at).find((e) => !e.by && turn(rec.heading, e.out) === side);
    const arrow = side === -180 ? '<path d="M11 14V-1a9 9 0 0 0-18 0v4" class="bend"/><path d="M-14 1H0L-7 11Z"/>' : `<path transform="rotate(${side})" d="M-4 14V-1h-7L0-15 11-1H4v15Z"/>`;
    return `<button type="button" data-pad="${side}"><svg viewBox="-18 -18 36 36" aria-hidden="true">${arrow}</svg>${rec.ask || Math.abs(side) === 45 ? SIDES[side].at : SIDES[side].go}${near ? `<small>${esc(map.places[near.to].name)}</small>` : ''}</button>`;
  }

  // 可以點的地名：這個方向記過的、常用的、同一層樓其他記過的。
  function nameChips() {
    const { leg } = rec, floor = leg.floor ?? map.places[rec.at].floor, prefix = floor === 1 ? '' : floorName(floor);
    const known = exits(map, rec.at).filter((e) => turn(e.out, leg.out) === 0 && e.by === leg.by).map((e) => e.to);
    const others = placesInOrder(map).filter((p) => p.floor === floor && p.id !== rec.at && !known.includes(p.id)).map((p) => p.id);
    const zones = HOSPITAL.zones.filter((zone) => zone.floor === floor).map((zone) => zone.name);
    const fresh = leg.by ? [prefix + ENTRANCE[leg.by]] : [...zones, ...WANTED.filter((name) => !/區/.test(name)), ...COMMON.map((name) => (name.endsWith('口') ? prefix + name : name))];
    const old = (id) => `<button type="button" class="chip old" data-id="${id}">${esc(map.places[id].name)}</button>`;
    const chip = (name) => `<button type="button" class="chip" data-name="${name}">${name}</button>`;
    return [
      ...known.map(old), ...fresh.filter((name) => name === '轉角' || !named(name, floor)).map(chip),
      others.length ? `<p>回到記過的地方</p>${others.map(old).join('')}` : '',
    ].join('');
  }

  function renderRecord() {
    const places = placesInOrder(map), here = rec && map.places[rec.at], walking = Boolean(rec?.leg) && !rec.ask;
    const missing = WANTED.filter((name) => !has(name)), standing = Boolean(rec) && !rec.ask && !walking && !riding;
    const shot = rec && !rec.ask ? pictureOf(photoAt(map, rec.at, rec.heading)?.id) : null; // 站在這裡拍的
    if (!rec) {
      put('recTitle', places.length ? '接著記路線' : '走一趟，把路線記下來');
      put('recText', `在醫院裡實際走一次。${canShoot ? '先拍一張，' : ''}按往哪邊走，走到下一個轉彎或地點，再按它的名字，一直重複。${places.length ? '' : '第一次先走一段就好，例如大門到 E 區。'}`);
    } else if (rec.ask) {
      const { near, by } = rec.ask, { name, floor } = map.places[near];
      put('recTitle', spaced(`${by ? `往 ${floorName(floor)}的${by}` : name}在哪一邊？`));
      put('recText', spaced(`你在${map.places[rec.ask.to].name}。照你現在面向的方向回答。`));
    } else if (walking) {
      const { by, floor, out } = rec.leg;
      put('recTitle', by ? `${RIDES[by]}到 ${floorName(floor)}` : `${SIDES[turn(rec.heading, out)].go}，走到哪裡？`);
      put('recText', `${by ? `出了${by}` : '走到下一個轉彎或地點'}，站在那裡點它的名字。名字之後可以改。`);
    } else {
      const behind = exits(map, rec.at).find((e) => e.by && turn(rec.heading, e.out) === -180)?.by;
      const face = places.length < 2 ? '面向裡面' : behind ? `背對${behind}` : '面向你剛才走的方向';
      put('recTitle', spaced(`你在${here.name}`));
      put('recText', riding ? '選好再出發，到了再按地名。' : shot ? '拍好了。接下來往哪邊走？'
        : canShoot ? `${face}，拍一張眼前的樣子，再按往哪邊走。別拍到人臉和名字。` : `${face}，接下來往哪邊走？`);
    }
    $('shootBox').hidden = !standing || !canShoot;
    $('shootLabel').classList.toggle('again', Boolean(shot));
    put('shootText', shot ? '重拍' : '拍眼前的樣子');
    draw('shotNow', shot ? photoScene(shot, '剛才拍的照片') : '');
    $('preview').hidden = !walking || !shot;
    draw('shotArrow', walking && shot ? photoScene(shot, '病人會看到的照片和箭頭', { side: turn(rec.heading, rec.leg.out) }, LOOKS.visit[0]) : '');

    renderSaved();
    $('recStart').hidden = Boolean(rec);
    $('resumeBox').hidden = !places.length;
    $('example').hidden = places.length > 0;
    for (const id of ['resume', 'jump']) { draw(id, `<option value="">選一個地方</option>${options(places)}`); $(id).value = ''; }
    $('pad').hidden = !rec || walking || riding;
    if (!$('pad').hidden) draw('pad', PAD.map(padButton).join(''));
    $('ride').hidden = !riding;
    $('reach').hidden = !walking;
    if (walking) draw('names', nameChips());
    $('recTools').hidden = !rec || walking || riding || Boolean(rec.ask) || places.length < 2;

    $('routes').hidden = places.length < 2;
    put('routeTitle', `記下 ${places.length} 個地點`);
    put('missing', missing.length ? `還沒記到：${missing.join('、').replaceAll(' ', '\u00a0')}` : '病人常去的地方都記到了。');
    for (const id of ['from', 'to']) draw(id, options(places));
    if (places.length) {
      $('from').value = map.places[trip.from] ? trip.from : places[0].id; // 沒選過就看起點到剛記好的地方
      $('to').value = map.places[trip.to] ? trip.to : places.at(-1).id;
    }
    renderTrial();
    draw('places', places.map((place) => `<li><span>${floorName(place.floor)}</span><input data-place="${place.id}" maxlength="20" aria-label="地點名稱"><button type="button" data-remove="${place.id}">刪除</button></li>`).join(''));
    for (const input of $('places').querySelectorAll('input')) if (input !== document.activeElement) input.value = map.places[input.dataset.place].name;
  }

  // 記了幾段、存到哪裡、要不要自己複製，放在最上面，走的時候一直看得到。
  function renderSaved() {
    const text = JSON.stringify(map), count = Object.keys(map.ways).length, shots = shotCount();
    const taken = copied === text, cloud = savedAs === 'synced' && !shots;
    const halfway = Boolean(rec?.leg || rec?.ask?.way); // 走到一半，這一段還不在 map 裡，現在複製會漏掉
    $('savedBar').hidden = !count || !hasNews(map, ROUTES); // 已經放進 routes.js 的不用再交一次
    put('saved', halfway ? `已記 ${count} 段，這一段還沒。\n照下面按完，才會記進去。`
      : stuck ? '照片存不進這支手機，先別關掉。\n記完馬上傳到電腦。'
      : taken ? (shots ? '傳出去了。\n到電腦跟 Claude 說「傳好了」。' : '已複製。\n到 Claude 的對話貼上，再送出。')
      : shots ? `${amount()}，\n都還在這支手機。`
      : cloud ? `已記 ${count} 段，已存到雲端。`
      : savedAs === 'failed' ? `已記 ${count} 段，還沒存到雲端，\n連上網路會再試。`
      : `已記 ${count} 段，只在這支手機。\n記完按複製，貼給 Claude。`);
    $('copy').hidden = cloud || halfway;
    put('copy', shots ? (taken ? '再傳一次' : '傳到電腦') : taken ? '再複製' : '複製路線');
    if (halfway || $('copyText').value !== text) $('copyBox').hidden = true; // 又記了新的，攤開的那份就舊了
  }

  // 有照片就包成一個檔案，用手機的分享功能傳到電腦。不能分享的瀏覽器就存成檔案。
  async function sendRoutes() {
    const text = JSON.stringify(map), data = pack(map, pictures), type = 'text/html', now = Date.now();
    const name = `看診路線-${dayOf(now).slice(5)}-${timeOf(now).replace(':', '')}.html`, file = new File([data], name, { type });
    try {
      if (!navigator.canShare?.({ files: [file] })) await saveFile(name, type, data);
      else await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name === 'AbortError') return; // 自己關掉分享的畫面，不算傳了
      await saveFile(name, type, data);
    }
    copied = text;
    renderSaved();
  }

  // 照片放進手機。放不進去的先留在畫面上，下次拍照或再打開畫面時再試。
  async function storePhotos() {
    let failed = false;
    for (const id of loose) {
      try { if (pictures[id]) await shelf.put(id, pictures[id]); loose.delete(id); } catch { failed = true; break; }
    }
    stuck = failed;
    renderSaved();
  }

  // 有些瀏覽器不讓網頁直接複製：先改用選取文字的老方法，再不行就把文字攤開，讓他自己複製。
  async function copyRoutes() {
    const text = JSON.stringify(map), box = $('copyText');
    let done = await navigator.clipboard?.writeText(text).then(() => true, () => false);
    if (!done) {
      box.value = text;
      $('copyBox').hidden = false;
      box.focus();
      box.setSelectionRange(0, text.length);
      done = document.execCommand('copy');
    }
    $('copyBox').hidden = done;
    if (done) copied = text;
    renderSaved();
  }

  function renderTrial() {
    const from = $('from').value, to = $('to').value, path = from && to ? findPath(map, from, to) : null;
    const moves = path ? movesOf(map, path, facingOut(map, from)) : [];
    draw('trial', !path ? '<li>這兩個地方還沒接起來。</li>' : !moves.length ? '<li>選兩個不同的地方。</li>'
      : moves.map((move, i) => { const { label, detail } = sayMove(map, move, i === moves.length - 1); return `<li><b>${esc(label)}</b> ${esc(detail)}</li>`; }).join(''));
    draw('sketch', sketch(map, rec?.ask ? { at: rec.ask.to, heading: null } : rec, path ?? []));
  }

  // 同一層樓已經有同名的地點，就當成同一個；「轉角」這種到處都有的就編號。
  function reachNamed(name) {
    const same = named(name, rec.leg.floor ?? map.places[rec.at].floor);
    if (same && name !== '轉角') return record(arrive(map, rec, { id: same.id }, Date.now()));
    const last = Math.max(0, ...Object.values(map.places).filter(isCorner).map((place) => Number(place.name.replace(/\D/g, '')) || 1));
    record(arrive(map, rec, { name: name === '轉角' && last ? `轉角 ${last + 1}` : name }, Date.now()));
  }

  const floorOptions = (first) => FLOORS.map((floor) => `<option value="${floor}" ${floor === first ? 'selected' : ''}>${floorName(floor)}</option>`).join('');
  $('example').insertAdjacentHTML('beforeend', sketch(sampleMap()));
  $('startFloor').innerHTML = floorOptions(1);
  $('rideFloor').innerHTML = floorOptions(2);
  $('rideBy').insertAdjacentHTML('beforeend', radios('by', Object.keys(RIDES).map((by) => [by, by]), '電梯'));
  $('rideSide').insertAdjacentHTML('beforeend', radios('side', [0, -90, 90, -180].map((side) => [String(side), SIDES[side].at]), '0'));

  $('recStart').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('startName').value.trim() || '起點', floor = Number($('startFloor').value), same = named(name, floor);
    record(same ? stand(map, same.id) : begin(map, name, floor, Date.now()));
  });
  $('resume').addEventListener('change', (e) => { if (e.target.value) record(stand(map, e.target.value)); });
  $('pad').addEventListener('click', (e) => {
    const { pad } = e.target.closest('button')?.dataset ?? {};
    if (pad === undefined) return;
    if (pad === 'undo') return undo();
    if (pad === 'ride') { riding = true; renderRecord(); return scrollTo(0, 0); }
    record(rec.ask ? answer(map, rec, Number(pad), Date.now()) : leave(map, rec, Number(pad), Date.now()));
  });
  $('ride').addEventListener('submit', (e) => {
    e.preventDefault();
    record(leave(map, rec, Number(radio('side')), Date.now(), { by: radio('by'), floor: Number($('rideFloor').value) }));
  });
  $('rideCancel').addEventListener('click', () => { riding = false; renderRecord(); });
  $('names').addEventListener('click', (e) => {
    const { id, name } = e.target.dataset;
    if (id) record(arrive(map, rec, { id }, Date.now()));
    if (name) reachNamed(name);
  });
  $('recName').addEventListener('submit', (e) => { e.preventDefault(); const name = $('placeName').value.trim(); e.target.reset(); if (name) reachNamed(name); });
  $('reachUndo').addEventListener('click', undo);
  $('jump').addEventListener('change', (e) => { if (e.target.value) record(jump(map, rec, e.target.value)); });
  $('turnAround').addEventListener('click', () => {
    if (rec.shot) map = discard(map, [rec.shot]); // 剛才那張記成別的方向了，要重拍
    record(stand(map, rec.at));
  });
  for (const end of ['from', 'to']) $(end).addEventListener('change', () => { trip[end] = $(end).value; renderTrial(); });
  $('places').addEventListener('change', (e) => {
    const { place } = e.target.dataset, name = e.target.value.trim();
    if (!map.places[place]) return;
    if (name) map = renamePlace(map, place, name, Date.now()); else e.target.value = map.places[place].name;
    keep();
  });
  $('places').addEventListener('click', (e) => {
    const { remove } = e.target.dataset;
    if (remove) twice(e.target, '連同相接的路一起刪？', () => { map = removePlace(map, remove); log = []; keep(); });
  });
  $('copy').addEventListener('click', () => (shotCount() ? sendRoutes() : copyRoutes()));
  $('shoot').addEventListener('click', (e) => { e.target.value = ''; }); // 選同一張也要算
  $('shoot').addEventListener('change', async (e) => {
    const [file] = e.target.files, { at, heading } = rec;
    if (!file) return;
    put('shootText', '存照片中…');
    const data = await shrink(file).catch(() => null);
    if (data && map.places[at]) {
      const taken = shoot(map, { at, heading }, Date.now());
      map = taken.map;
      if (rec?.at === at) rec = { ...rec, shot: taken.id };
      pictures[taken.id] = data;
      loose.add(taken.id);
      keep();
      storePhotos();
    } else renderRecord();
    if (!data) put('recText', '這張照片讀不出來，再拍一次。');
  });
  // 先在別的地方練習過，真的要記之前清掉。已經公開的路線留著。
  $('wipe').addEventListener('click', (e) => twice(e.target, `${amount()}都刪掉？再按一次`, () => {
    const mine = ['places', 'ways', 'photos'].flatMap((kind) => Object.keys(map[kind]).filter((id) => !ROUTES[kind]?.[id]));
    map = window.claude ? discard(map, mine) : merge(ROUTES, noMap()); // 雲端也有一份的，要留下刪掉的紀錄
    ([rec, log, copied, riding, trip] = [null, [], null, false, {}]);
    keep();
    scrollTo(0, 0);
  }));

  /* ---------- 切換頁面、存檔、啟動 ---------- */

  // 病人只看得到看診頁。另外兩頁要從網址打開，打開過哪一頁，才會有切換到那一頁的按鈕。在 Claude 裡是自己用的，三頁都有。
  let opened = window.claude ? ['desk', 'record'] : load('opened') ?? [];
  function showTab() {
    const tab = ['desk', 'record'].find((name) => location.hash === `#${name}`) ?? 'visit';
    if (tab !== 'visit' && !opened.includes(tab)) save('opened', opened = [...opened, tab]);
    document.body.dataset.tab = tab;
    document.body.toggleAttribute('data-staff', opened.length > 0);
    for (const name of ['visit', 'desk', 'record']) $(`${name}Page`).hidden = name !== tab;
    for (const link of document.querySelectorAll('nav a')) {
      const name = link.hash.slice(1);
      link.hidden = name !== 'visit' && !opened.includes(name);
      link.setAttribute('aria-current', name === tab ? 'page' : 'false');
    }
    scrollTo(0, 0);
  }
  addEventListener('hashchange', () => { showTab(); scanned(); renderVisit(); });

  const desk = startDesk((card) => {
    demo = { map, visit: follow(null, card, map, placesInOrder(map)[0]?.id ?? null), past: [], name: '病人掃了會看到這樣' };
    location.hash = '#visit';
    openCalls();
  });

  const report = (status) => { savedAs = status; renderSaved(); };
  const fields = () => [...document.querySelectorAll('#start input, #orders input, #deskForm input, #placeName')];
  const valueOf = (input) => (/checkbox|radio/.test(input.type) ? input.checked : input.value);

  const hot = window.claude?.hot;
  hot?.snapshot(() => ({ visit, past, map, rec, log, demo, card: desk.card(), typed: fields().map((input) => [input.id, valueOf(input)]) }));
  function start(saved) {
    if (saved?.typed) {
      ({ visit, past = [], rec, log, demo } = saved);
      if (saved.map) map = merge(map, saved.map); // 手機不給存、雲端也沒存到的時候，路線只剩這一份
      for (const [id, value] of saved.typed) if ($(id)) $(id)[typeof value === 'boolean' ? 'checked' : 'value'] = value;
      desk.show(saved.card ?? null);
    } else if (rec?.at && Date.now() - load('record').t > 600000) rec = null; // 隔了一段時間，要重新確認站在哪、面向哪
    if (rec?.at && !map.places[rec.at]) rec = null;
    startTidy();
    showTab();
    scanned();
    renderVisit();
    openCalls();
    renderRecord();
    shelf.all().then((kept) => { pictures = { ...kept, ...pictures }; renderVisit(); renderRecord(); }, () => {});
    push = syncRoutes({ mine: () => map, report, receive: (theirs) => {
      if (!hasNews(theirs, map)) return;
      map = merge(map, theirs);
      save('routes', map);
      if (rec?.at && !map.places[rec.at]) rec = null;
      renderVisit();
      renderRecord();
    } });
    setInterval(renderVisit, 30000);
    addEventListener('visibilitychange', () => { if (!document.hidden) { broken.clear(); renderVisit(); storePhotos(); } });
  }
  if (hot?.ready) hot.ready(start); else start(hot?.data);
}
