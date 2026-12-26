// 路線圖和找路。不需要平面圖，也不需要電子羅盤，只要有人走過一趟。
// places：{ 編號: { name, floor } }。ways：{ 編號: { a, b, out, in, sec, by } }，從 a 走到 b。
// out 是離開 a 時面向的角度，in 是抵達 b 時面向的角度；0 是起點的正前方，順時針為正。
// photos：{ 編號: { at, facing } }，站在 at、面向 facing 時拍的現場照片。
const STAIRS_COST = 300; // 有電梯或手扶梯時，不帶病人走樓梯

const SIDES = {
  0: { go: '直走', at: '前面' }, 45: { go: '往右前方走', at: '右前方' }, 90: { go: '右轉', at: '右手邊' }, 135: { go: '往右後方走', at: '右後方' },
  '-180': { go: '往回走', at: '後面' }, '-135': { go: '往左後方走', at: '左後方' }, '-90': { go: '左轉', at: '左手邊' }, '-45': { go: '往左前方走', at: '左前方' },
};
const RIDES = { 電梯: '搭電梯', 手扶梯: '搭手扶梯', 樓梯: '走樓梯' };

const floorName = (floor) => (floor < 0 ? `地下 ${-floor} 樓` : `${floor} 樓`);

// 名字裡已經寫了樓層（「2 樓電梯口」）就不重複。
const placeLabel = ({ name, floor }) => spaced(name.startsWith(floorName(floor)) ? name : `${floorName(floor)}，${name}`);

// 中文和數字、英文之間留一個空格。
const spaced = (text) => text.replace(/([一-鿿])(?=[A-Za-z0-9])|([A-Za-z0-9])(?=[一-鿿])/g, '$& ');

// 「轉角 3」的編號是記路線時分辨用的，現場沒有寫，所以跟病人只說「轉角」。
const isCorner = ({ name }) => /^轉角\s*\d*$/.test(name);
const sayName = (place) => (isCorner(place) ? '轉角' : place.name);

// 面向 from 時，要往 to 走該怎麼轉。取最接近的 45 度，-180 是往回走。
const turn = (from, to) => ((((Math.round((to - from) / 45) * 45 + 180) % 360) + 360) % 360) - 180;

// 從一個地點可以往哪走。反過來走同一條路時，兩端的方向對調並轉 180 度。
const exits = (map, id) => Object.values(map.ways).flatMap((way) => {
  const { a, b, sec, by } = way;
  if (a === id) return [{ from: a, to: b, out: way.out, in: way.in, sec, by }];
  if (b === id) return [{ from: b, to: a, out: way.in + 180, in: way.out + 180, sec, by }];
  return [];
});

// 站在走廊盡頭（例如櫃台前）時，轉身只有一個方向可以走；其他地方就不知道人面向哪裡。
function facingOut(map, id) {
  const ways = exits(map, id);
  return ways.length === 1 ? ways[0].out : null;
}

// 站在 id、面向 heading 時會看到的現場照片，同一邊有好幾張就用最新的。heading 是 null 就隨便一張。
function photoAt(map, id, heading) {
  const [hit] = Object.entries(map.photos ?? {})
    .filter(([, photo]) => photo.at === id && (heading === null || turn(heading, photo.facing) === 0))
    .sort(([, a], [, b]) => b.t - a.t);
  return hit ? { id: hit[0], ...hit[1] } : null;
}

// 花最少時間的路（Dijkstra）。走不到就回傳 null。
function findPath(map, from, to, liftOnly = false) {
  const best = { [from]: 0 }, by = {}, open = new Set([from]);
  while (open.size) {
    const id = [...open].reduce((a, b) => (best[b] < best[a] ? b : a));
    if (id === to) break;
    open.delete(id);
    for (const leg of exits(map, id)) {
      if (liftOnly && leg.by && leg.by !== '電梯') continue;
      const total = best[id] + leg.sec + (leg.by === '樓梯' ? STAIRS_COST : 0);
      if (total < (best[leg.to] ?? Infinity)) {
        best[leg.to] = total;
        by[leg.to] = leg;
        open.add(leg.to);
      }
    }
  }
  if (best[to] === undefined) return null;
  const path = [];
  for (let id = to; id !== from; id = by[id].from) path.unshift(by[id]);
  return path;
}

// 把路變成病人要做的動作。一路直走的併成一個，經過的地點放在 via。heading 是 null 代表不知道面向哪裡。
function movesOf(map, path, heading) {
  const list = [];
  for (const leg of path) {
    const side = heading === null ? null : turn(heading, leg.out), last = list.at(-1);
    if (side === 0 && !leg.by && last && !last.by && last.side !== null) {
      Object.assign(last, { via: [...last.via, leg.from], to: leg.to, in: leg.in, sec: last.sec + leg.sec });
    } else {
      list.push({ ...leg, side, via: [], floor: map.places[leg.to].floor, up: map.places[leg.to].floor > map.places[leg.from].floor });
    }
    heading = leg.in;
  }
  return list;
}

function sayMove(map, move, last = false) {
  const name = sayName(map.places[move.to]), via = move.via.map((id) => map.places[id]), corners = via.filter(isCorner).length;
  if (move.by) {
    return { label: `${RIDES[move.by]}到 ${floorName(move.floor)}`, detail: move.side === null ? '' : `${move.by}在${SIDES[move.side].at}。` };
  }
  if (move.side === null) return { label: spaced(`往${name}走`), detail: spaced(`先找到${name}的方向。`) };
  const passed = [...via.filter((place) => !isCorner(place)).map(sayName), ...(corners ? [`${corners} 個轉角`] : [])];
  const passing = passed.length ? `經過${passed.join('、')}，` : '';
  return { label: SIDES[move.side].go, detail: spaced(`${passing}走到${name}${last ? '就到了' : ''}。`) };
}
