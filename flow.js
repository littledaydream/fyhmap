// 看診流程：永遠只回答一個問題，「下一步是什麼」。狀態是純 JSON，畫面只負責畫出 view() 的結果。
const NEAR = 5; // 號碼差 5 以內就先回診間。看診號常常跳號，實際等的人只會更少
const STALE = 10; // 叫號超過幾分鐘沒更新，就請病人再看一次

// 每種站的底色和字色。
const BLUE = ['#0b5cad', '#ffffff'], YELLOW = ['#f2b100', '#1d1600'];
const LOOKS = { reg: YELLOW, test: ['#6a3d9a', '#ffffff'], checkin: BLUE, visit: BLUE, review: BLUE, pay: YELLOW, rx: ['#0d7580', '#ffffff'], next: ['#c4470b', '#ffffff'], home: YELLOW };

const DOING = { 抽血: '抽血', 驗尿: '驗尿', 'X 光': '照 X 光' };
const doing = (name) => DOING[name] ?? `做${name}`;

const CLINIC = [['checkin', '報到'], ['visit', '看診']], PAY = ['pay', '批價繳費'], RX = ['rx', '領藥'], HOME = ['home', '回家'];
const makeSteps = (kinds, made = 0) => kinds.map(([kind, name, more], i) => ({ id: `s${made + i}`, kind, name, ...more }));

// start 是出發的地點（路線圖裡的編號），人在那裡面向裡面。
function startVisit({ room, mine = null, shift, day, tests = [], liftOnly = false }, start = null) {
  const steps = makeSteps([...tests.map((name) => ['test', name]), ...CLINIC, PAY, RX, HOME]);
  return { room, mine, shift, day, liftOnly, steps, made: steps.length, asking: false, call: null, rxMine: '', start, at: start, heading: start ? 0 : null, here: null };
}

const todoOf = (v) => v.steps.filter((s) => !s.done);
const waiting = (v, kind) => todoOf(v).some((s) => s.kind === kind);
// 步驟沒寫診間，就是現在這一診。
const roomOf = (v, step) => step.room ?? v.room;
// 要加入日曆的看診：{ date, time, no }，護理人員排的還有 room。
const bookingOf = (v, step) => ({ date: '', time: HOSPITAL.shifts[v.shift].start, no: '', ...v.booked?.[step.id] });
const book = (v, step, more) => ({ ...v, booked: { ...v.booked, [step.id]: { ...bookingOf(v, step), ...more } } });

// 護理人員的 QR code（card，見 card.js）接到今天的流程後面；手機上還沒有流程就從這裡開始。
function follow(v, card, map, start = null) {
  const { day, from, room, shift, no = null, on } = card, today = room && !on;
  const rx = card.rx ? [['rx', '領藥', { must: true }]] : today || card.back ? [RX] : []; // 還要再看一診的，看完會問有沒有開藥
  const old = v ?? { ...startVisit({ room: from, shift: shift ?? 'am', day }, start), steps: [] }, todo = todoOf(old);
  let { made } = old;
  const make = (...kinds) => { const steps = makeSteps(kinds, made); made += kinds.length; return steps; };
  // 已經離開的那一診算看完了。要換診間了，所以把原本的寫在步驟上。
  const left = todo.filter((s) => ['checkin', 'visit', 'review'].includes(s.kind) && roomOf(old, s) === from).map((s) => ({ ...s, done: true }));
  const done = [...old.steps.filter((s) => s.done), ...left].map((s) => ({ room: old.room, ...s }));
  const booking = on ? make(['next', '下次看診加入日曆']) : [];
  const steps = [
    ...done,
    ...(card.reg ? make(['reg', '掛號', room ? { room } : {}]) : []),
    ...todo.filter((s) => s.kind === 'test' && !card.tests.includes(s.name)), // 本來就要做、還沒做的檢查
    ...make(...card.tests.map((name) => ['test', name, { must: true }]), ...(today ? CLINIC : []), ...(card.back ? [['review', '回診間看結果', { room: from }]] : []), PAY, ...rx),
    ...todo.filter((s) => s.kind === 'next'), ...booking, ...make(HOME),
  ];
  const at = roomSpot(map, from) ?? old.at;
  const next = {
    ...old, day, steps, made, at, heading: from ? facingOut(map, at) : old.heading, here: null, asking: false, liftOnly: Boolean(old.liftOnly || card.liftOnly),
    ...(today ? { room, shift, mine: no ?? (room === old.room ? old.mine : null), call: room === old.room ? old.call : null } : {}),
  };
  return on ? book(next, booking[0], { date: on, time: HOSPITAL.shifts[shift].start, no: no ?? '', room }) : next;
}

const clock = (v, which) => Date.parse(`${v.day}T${HOSPITAL.shifts[v.shift][which]}:00+08:00`);

// 前面最多還有幾位。還沒看叫號，或不知道自己幾號，就是 null；過號是負數。
const aheadOf = (v) => (v.mine && v.call ? v.mine - Math.max(1, v.call.no) : null);
const minutesSince = (v, now) => (v.call ? Math.floor((now - v.call.at) / 60000) : null);
const isStale = (v, now) => v.call !== null && minutesSince(v, now) >= STALE;

// 比對地點名稱：不管空格、大小寫和開頭的 0，「5 診」也不會誤中「35 診」。
const plain = (text) => text.normalize('NFKC').toLowerCase().replace(/\s/g, '').replace(/(^|\D)0+(?=\d)/g, '$1');
const mentions = (text, name) => new RegExp(`(^|\\D)${plain(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(plain(text));

function findPlace(map, names) {
  for (const name of names) {
    const [hit] = placesInOrder(map).filter((p) => mentions(p.name, name)).sort((a, b) => a.name.length - b.name.length);
    if (hit) return hit.id;
  }
  return null;
}
// 由準到粗找：先找診間本身，再找整區。
const roomSpot = (map, room) => (room ? findPlace(map, [`${room}診`, zoneOf(room)?.name].filter(Boolean)) : null);

// 這一步要去的地點。
function spotOf(map, v, step) {
  if (step.kind === 'home') return map.places[v.start] ? v.start : null;
  const names = { test: [step.name], reg: ['批掛', '掛號'], pay: ['批掛', '批價', '繳費'], rx: ['藥局', '領藥'], next: [] }[step.kind];
  return names ? findPlace(map, names) : roomSpot(map, roomOf(v, step));
}

const arrived = (map, v, step) => v.here === step.id || (v.at !== null && v.at === spotOf(map, v, step));

// 現在該做哪一步。通常照順序，只有看診前的檢查會讓路給報到和看診。
function currentStep(v, map, now) {
  const todo = todoOf(v), first = todo[0];
  if (first.kind !== 'test' || first.must || arrived(map, v, first)) return first; // 護理人員排的照順序，已經在做檢查的人不中途叫走
  const checkin = todo.find((s) => s.kind === 'checkin'), visit = todo.find((s) => s.kind === 'visit');
  if (checkin) return now >= clock(v, 'start') ? checkin : first;
  const ahead = aheadOf(v);
  return visit && ahead !== null && ahead <= NEAR ? visit : first;
}

const roomPlace = (room) => {
  const zone = zoneOf(room);
  return zone ? `${floorName(zone.floor)} ${zone.name}` : '';
};

function placeText(map, v, step) {
  if (step.kind === 'pay' || step.kind === 'reg') return '1 樓玉山大廳，批掛櫃台';
  if (step.kind === 'rx') return '1 樓，門診藥局';
  if (step.kind === 'next') { const { date, room } = bookingOf(v, step); return room ? `${dayText({ date })}，${room} 診` : ''; }
  const place = map.places[spotOf(map, v, step)];
  if (step.kind === 'test' || step.kind === 'home') return place ? placeLabel(place) : '';
  const room = roomOf(v, step), zone = zoneOf(room);
  return zone ? `${zone.sure ? '' : '可能在 '}${roomPlace(room)}，${room} 診` : `${room} 診`;
}

// 本來排在這一步前面、還沒做的檢查。
function skippedTests(v, step) {
  const todo = todoOf(v);
  return todo.slice(0, todo.findIndex((s) => s.id === step.id)).filter((s) => s.kind === 'test').map((s) => s.name).join('、');
}

// 還沒到之前的標題和理由。
function goText(v, step, now) {
  const room = `${roomOf(v, step)} 診`, shift = HOSPITAL.shifts[v.shift], latest = `${shift.name}診最晚 ${shift.latest} 報到。`;
  const ahead = aheadOf(v), skipped = skippedTests(v, step);
  switch (step.kind) {
    case 'reg': return ['去批掛櫃台掛號', `帶健保卡${step.room ? `，跟櫃台說要掛 ${room}` : ''}。`];
    case 'test': {
      const title = `先去${doing(step.name)}`, clinic = todoOf(v).find((s) => ['checkin', 'visit', 'review'].includes(s.kind));
      if (step.must && clinic) return [title, `做完${clinic.kind === 'review' ? '回' : '再去'} ${roomOf(v, clinic)} 診。`];
      if (!waiting(v, 'visit')) return [`去${doing(step.name)}`, ''];
      if (waiting(v, 'checkin')) return [title, `還沒開始看診，先做檢查。${latest}`];
      if (ahead === null) return [title, '先看一下叫到幾號，確定來得及。'];
      return [title, isStale(v, now) ? `叫號是 ${minutesSince(v, now)} 分鐘前看的，先再看一次。` : `前面最多還有 ${ahead} 位，來得及先做。`];
    }
    case 'checkin': return [`到 ${room}報到`, `${now < clock(v, 'start') ? `${shift.start} 開始看診。` : ''}${latest}${skipped ? '報到完再去做檢查。' : ''}`];
    case 'visit': {
      if (ahead === null) return [`回 ${room}等看診`, ''];
      if (ahead < 0) return [`過號了，先回 ${room}`, '到了先跟護理師說。'];
      if (ahead > NEAR) return [`回 ${room}等看診`, `前面最多還有 ${ahead} 位。`];
      return [`快輪到你了，回 ${room}`, `前面最多剩 ${ahead} 位。${skipped ? `${skipped}還沒做，到了跟護理師說。` : ''}`];
    }
    case 'review': return [`回 ${room}看結果`, '檢查都做完了。'];
    case 'pay': return ['去批價繳費', '帶著批價單和健保卡。'];
    case 'rx': return ['去領藥', v.rxMine ? `你的領藥號是 ${v.rxMine}。` : '領藥號印在處方箋上。'];
    default: return ['可以回家了', ''];
  }
}

// 沒有記過路線時，只能說在哪一區。
function whereText(v, step) {
  if (step.kind === 'pay' || step.kind === 'reg') return ['到 1 樓玉山大廳', '批掛櫃台在大廳裡。'];
  if (step.kind === 'rx') return ['到 1 樓門診藥局', '照現場指標走。'];
  if (step.kind === 'test') return ['看檢查單上寫的地點', '找不到就問服務台。'];
  const room = roomOf(v, step);
  return zoneOf(room) ? [`到 ${roomPlace(room)}`, `照現場指標找 ${room} 診。`] : [`找 ${room} 診`, '位置看掛號單，或問服務台。'];
}

// 到了之後：標題、大字、補充、按鈕。
function hereText(map, v, step) {
  const room = `${roomOf(v, step)} 診`, ahead = aheadOf(v), shift = HOSPITAL.shifts[v.shift];
  switch (step.kind) {
    case 'reg': return ['在這裡掛號', '抽號碼牌，等叫號', waiting(v, 'visit') ? '掛好以後，把看診號填在最上面。' : '', '我掛好了'];
    case 'test': return [`在這裡${doing(step.name)}`, '健保卡和檢查單交給櫃台', '', '我做完了'];
    case 'checkin': return ['插健保卡報到', `到 ${room}插卡`, `${shift.name}診最晚 ${shift.latest} 報到。`, '我報到了'];
    case 'visit': {
      const act = '我看完診了', big = ahead ? `前面最多還有 ${ahead} 位` : '下一位就是你', skipped = skippedTests(v, step);
      if (ahead === null) return [`在 ${room}外面等`, v.mine ? '現在叫到幾號？' : '聽叫號', v.mine ? '填在最上面，就知道前面還有幾位。' : '填上你的號碼，就知道前面還有幾位。', act];
      if (ahead < 0) return ['叫號已經過了你的號碼', '跟護理師說你到了', '護理師會重新安排。', act];
      if (skipped && ahead <= NEAR) return [`快輪到你了，在 ${room}外面等`, big, `${skipped}還沒做，先跟護理師說。`, act];
      return [`在 ${room}外面等`, big, '看診號會跳號，實際通常更快。', act];
    }
    case 'review': return [`在 ${room}外面等`, '跟護理師說檢查做完了', '', '我看完結果了'];
    case 'pay': return ['在這裡繳費', '抽號碼牌，等叫號', '大廳入口還有兩台自助繳費機，掃批價單上的條碼，只收現金。', '我繳完了'];
    default: return ['在藥局前面等', v.rxMine ? `等燈號到 ${v.rxMine}` : '看燈號，依序領藥', '領藥時拿出健保卡。', '我領到藥了'];
  }
}

function view(v, map, now) {
  if (v.asking) {
    const [color, ink] = LOOKS.next;
    return { phase: 'ask', step: null, color, ink, title: '醫師交代了什麼？', why: '照你聽到的勾，剩下的流程會排好。', place: '', big: '', detail: '', act: '', moves: [], then: [] };
  }
  const step = currentStep(v, map, now), [color, ink] = LOOKS[step.kind], spot = spotOf(map, v, step);
  const base = { step, color, ink, place: placeText(map, v, step), why: '', detail: '', act: '', moves: [], then: [] };
  if (step.kind === 'next') { const booking = bookingOf(v, step); return { ...base, phase: 'book', title: booking.room ? '下次看診加入日曆' : '回診加入日曆', big: '', booking }; }
  if (step.kind === 'home' && (arrived(map, v, step) || !v.at || !spot)) {
    const booked = v.steps.map((s) => bookingOf(v, s)).filter(({ date }) => date).map((booking) => (booking.room ? `${dayText(booking)} 到 ${booking.room} 診` : `回診 ${dayText(booking)}`));
    return { ...base, phase: 'end', title: '今天都完成了', big: booked.join('，') || '路上小心' };
  }

  if (arrived(map, v, step)) {
    if (step.kind === 'visit' && v.call && v.call.no === v.mine) return { ...base, phase: 'called', title: `輪到你了，請進 ${roomOf(v, step)} 診`, big: '輪到你了', act: '我看完診了' };
    const [title, big, detail, act] = hereText(map, v, step);
    return { ...base, phase: 'here', title, big, detail, act };
  }

  const [title, why] = goText(v, step, now), path = spot && v.at ? findPath(map, v.at, spot, v.liftOnly) : null;
  if (!path) {
    const [big, detail] = whereText(v, step), needLift = spot && v.at && v.liftOnly && findPath(map, v.at, spot);
    const gap = needLift ? '記過的路要走樓梯或手扶梯，電梯在哪裡請問服務台。' : spot && !v.at ? '選一下你在哪裡，就會有左右轉。' : '這段路還沒有左右轉的資料，先照現場指標走。';
    return { ...base, phase: 'go', title, why, big, detail, act: '我到了', gap, unrecorded: !needLift && !(spot && !v.at) };
  }
  // 不知道他面向哪裡時，有照片就請他先轉到跟照片一樣的方向，這樣也說得出左右轉。
  const shot = photoAt(map, v.at, v.heading ?? path[0].out) ?? (v.heading === null ? photoAt(map, v.at, null) : null);
  const moves = movesOf(map, path, v.heading ?? shot?.facing ?? null), said = moves.map((move, i) => sayMove(map, move, i === moves.length - 1));
  const goal = map.places[spot].name, isRoom = ['checkin', 'visit', 'review'].includes(step.kind);
  if (isRoom && !mentions(goal, `${roomOf(v, step)}診`)) said.at(-1).detail = spaced(`走到${goal}，再找${roomOf(v, step)} 診。`); // 只記到整區
  if (shot && v.heading === null) said[0].detail = `先轉到跟照片一樣的方向。${said[0].detail}`;
  const minutes = Math.ceil(moves.reduce((sum, move) => sum + move.sec, 0) / 60);
  return {
    ...base, phase: 'go', title, why, moves, place: `${base.place}，走路約 ${minutes} 分鐘`, big: said[0].label, detail: said[0].detail, then: said.slice(1),
    act: spaced(`我到${sayName(map.places[moves[0].to])}了`), goal,
    photo: shot?.id, ahead: photoAt(map, moves[0].to, moves[0].in)?.id, // 現在看到的、到了會看到的
    album: Object.keys(map.photos ?? {}).filter((id) => path.some((leg) => [leg.from, leg.to].includes(map.photos[id].at))), // 整段路的照片，先載好，電梯裡常常沒有訊號
  };
}

/* 病人按了什麼 */
const setCall = (v, no, now) => ({ ...v, call: no === null ? null : { no, at: now } });
const walked = (v, move) => ({ ...v, at: move.to, heading: move.in, here: null });
const standAt = (v, map, id) => ({ ...v, at: id, heading: id ? facingOut(map, id) : null, here: null });

function reached(v, map, now) {
  const step = currentStep(v, map, now);
  return { ...v, at: spotOf(map, v, step), heading: null, here: step.id };
}

// 做完這一步。做完的排到前面；看完診或看完結果，要問醫師交代了什麼。
function finish(v, map, now) {
  const step = currentStep(v, map, now), visit = todoOf(v).find((s) => s.kind === 'visit');
  return {
    ...v,
    steps: [...v.steps.filter((s) => s.done), { ...step, done: true }, ...todoOf(v).filter((s) => s.id !== step.id)],
    asking: step.kind === 'visit' || step.kind === 'review',
    here: step.kind === 'checkin' && visit ? visit.id : null,
    heading: v.at ? facingOut(map, v.at) : null,
  };
}

// 剛看完的那一診（做完的步驟排在最後一個）交代的事排進流程。要回診間看結果的話，藥和回診等看完結果再問。
function orders(v, { tests = [], review = false, rx = true, next = false }) {
  let made = v.made;
  const make = (kind, name, more) => ({ id: `s${made++}`, kind, name, ...more });
  const done = v.steps.filter((s) => s.done), todo = todoOf(v), skipped = todo.filter((s) => s.kind === 'test');
  let rest = todo.filter((s) => s.kind !== 'test');
  const extra = [...skipped, ...tests.map((name) => make('test', name)), ...(review ? [make('review', '回診間看結果', { room: roomOf(v, done.at(-1)) })] : [])];
  if (!review) {
    const home = rest.pop();
    if (!rx) rest = rest.filter((s) => s.kind !== 'rx' || s.must); // 前一診開的藥還是要領
    else if (!rest.some((s) => s.kind === 'rx')) rest.push(make('rx', '領藥'));
    if (next) rest.push(make('next', '回診加入日曆'));
    rest.push(home);
  }
  return { ...v, made, asking: false, steps: [...done, ...extra, ...rest] };
}

/* 病人自己改順序。回家固定在最後 */
function moveStep(v, id, by) {
  const steps = [...v.steps], from = steps.findIndex((s) => s.id === id), to = from + by;
  if (!steps[to] || steps[to].done || steps[to].kind === 'home' || steps[from].kind === 'home') return v;
  [steps[from], steps[to]] = [steps[to], steps[from]];
  return { ...v, steps };
}
const dropStep = (v, id) => ({ ...v, steps: v.steps.filter((s) => s.id !== id) });
const addTest = (v, name) => ({ ...v, made: v.made + 1, steps: [...v.steps.filter((s) => s.done), { id: `s${v.made}`, kind: 'test', name }, ...todoOf(v)] });
