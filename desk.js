// 護理人員的頁面：填病人接下來去哪裡，做成 QR code 給他掃。

// 給護理人員核對的清單。直接用病人那邊會排出來的步驟，看到的就是病人會走的。
function cardLines(card) {
  const map = noMap(), v = follow(null, card, map), when = card.room ? `${HOSPITAL.shifts[card.shift].name}${card.no ? ` ${card.no} 號` : ''}` : '';
  return v.steps.filter((s) => s.kind !== 'checkin' && s.kind !== 'home' && (s.kind !== 'rx' || s.must)).map((s) => {
    if (s.kind === 'visit') return [`${card.room} 診`, [roomPlace(card.room), when].filter(Boolean).join('，')];
    if (s.kind === 'review') return [`回 ${card.from} 診`, roomPlace(card.from)];
    if (s.kind === 'next') return [s.name, `${placeText(map, v, s)}，${when}`];
    return [s.name, placeText(map, v, s) || '地點看檢查單'];
  });
}

// tryOut(card)：先看病人那邊的畫面。
function startDesk(tryOut) {
  let card = null; // 做好、正在給病人掃的那一張
  const today = () => dayOf(Date.now());

  function readForm() {
    const from = roomNo($('deskFrom').value), to = roomNo($('deskRoom').value), room = to === from ? '' : to; // 填同一診就是做完再回來
    const later = room && $('deskDay').value > today();
    return {
      day: today(), from, tests: checked('deskTests'), liftOnly: $('deskLift').checked,
      ...(room ? { room, shift: radio('deskShift'), no: numberIn('deskNo'), reg: $('deskReg').checked } : {}),
      ...(later ? { on: $('deskDay').value } : {}),
      ...(from ? { back: $('deskBack').checked || Boolean(to && !room), rx: $('deskRx').checked } : {}),
    };
  }

  function renderForm() {
    const from = roomNo($('deskFrom').value), room = roomNo($('deskRoom').value), zone = zoneOf(room);
    for (const id of ['deskFrom', 'deskRoom']) { const no = roomNo($(id).value); $(id).setCustomValidity(!no || ROOM.test(no) ? '' : '請填診間號碼，例如 72'); }
    put('deskHint', !room ? '不用轉診就空著。' : !zone ? `${room} 診的位置沒有資料，病人會看到「問服務台」。` : `${room} 診${zone.sure ? '在' : '可能在'} ${roomPlace(room)}。`);
    $('deskToday').hidden = !from; // 從大門出發的人還沒看過診
    put('deskBackText', `最後回 ${from} 診看結果`);
    put('deskRxText', `${from} 診有開藥`);
    $('deskDay').min = today();
    if (!$('deskDay').value) $('deskDay').value = today();
  }

  function render() {
    $('deskForm').hidden = Boolean(card);
    $('card').hidden = !card;
    put('deskTitle', card ? '請病人用手機相機掃' : '病人接下來去哪裡？');
    put('deskText', card ? '掃了會打開網頁，一步一步帶他去，不用裝 App。' : '填好會變成一張 QR code，病人掃了就有人帶路。');
    if (!card) return renderForm();
    draw('qr', qrSvg(cardLink(card)));
    put('cardFrom', `${card.from ? `從 ${card.from} 診` : '從大門'}出發，${dayText({ date: card.day })}有效`);
    draw('cardSteps', cardLines(card).map(([name, detail]) => `<li><b>${esc(name)}</b><span>${esc(detail)}</span></li>`).join(''));
  }
  const show = (next) => { card = next; render(); scrollTo(0, 0); };

  $('deskShift').insertAdjacentHTML('beforeend', shiftRadios('deskShift'));
  $('deskTests').insertAdjacentHTML('beforeend', chips('deskTest', Object.values(HOSPITAL.tests)));
  $('deskFrom').value = load('desk')?.from ?? '';
  $('cardPrint').hidden = Boolean(window.claude); // 在 Claude 裡不能列印

  $('deskForm').addEventListener('input', renderForm);
  $('deskForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const next = readForm();
    save('desk', { from: next.from }); // 同一診不用每次重填
    show(next);
  });
  $('cardNext').addEventListener('click', () => {
    const from = $('deskFrom').value;
    $('deskForm').reset();
    $('deskFrom').value = from;
    $(`deskShift-${shiftNow(Date.now())}`).checked = true;
    show(null);
    $('deskRoom').focus();
  });
  $('cardEdit').addEventListener('click', () => show(null));
  $('cardPrint').addEventListener('click', () => print());
  $('cardTry').addEventListener('click', () => tryOut(card));
  render();
  return { card: () => card, show };
}
