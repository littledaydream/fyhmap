// 範例：照著劇本把一家虛構的醫院走一遍，用的就是記路線的那幾個函式。
// [方向, 走到哪裡, 幾秒, 搭什麼, 到幾樓]；只有名字的是走回記過的地方。方向永遠相對於走路的人。
const SAMPLE_WALK = [
  [0, '服務台', 18], [-90, '批掛櫃台', 24], ['服務台'], [0, '藥局', 24], ['服務台'], [90, '電梯口', 30],
  [-90, 'A 區路口', 25], [-90, 'A 區', 16], ['A 區路口'], [0, '抽血', 17], ['電梯口'],
  [0, 'B 區路口', 25], [-90, '35 診', 17], ['B 區路口'], [0, 'X 光', 16], ['電梯口'],
  [90, '2 樓電梯口', 45, '電梯', 2], [-90, 'E 區路口', 25], [-90, '心電圖', 17],
];

function sampleMap() {
  let now = 1, state = begin(noMap(), '大門', 1, now);
  const find = (name) => placesInOrder(state.map).find((place) => place.name === name).id;
  for (const [side, name, sec, by, floor] of SAMPLE_WALK) {
    now += 1;
    if (name === undefined) { state = jump(state.map, state.rec, find(side)); continue; }
    state = leave(state.map, state.rec, side, now, by ? { by, floor } : {});
    now += sec * 1000;
    state = arrive(state.map, state.rec, { name }, now);
  }
  return state.map;
}

function sampleVisit(map, day, shift, now) {
  const form = { room: '35', mine: 24, shift, day, tests: ['心電圖'] };
  return setCall(startVisit(form, placesInOrder(map)[0].id), 6, now);
}
