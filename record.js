// 記路線：走一趟，每一段按兩下（往哪邊、走到哪裡），路線圖就長出來。
// rec 是記錄的人：{ at, heading }。走在路上時多一個 leg；回到記過的地方、要確認方向時多一個 ask。
const noMap = () => ({ places: {}, ways: {}, gone: {} });

const write = (map, kind, id, value, now) => ({ ...map, [kind]: { ...map[kind], [id]: { ...value, t: now } } });
const newId = (kind, now) => kind + now.toString(36);
const placesInOrder = (map) => Object.entries(map.places).map(([id, place]) => ({ id, ...place })).sort((a, b) => a.made - b.made);

// 站在起點，面向要走的方向。
function begin(map, name, floor, now) {
  const id = newId('p', now);
  return { map: write(map, 'places', id, { name, floor, made: now }, now), rec: { at: id, heading: 0 }, added: [id] };
}

// 出發。side 是相對於現在面向的角度；ride 是 { by, floor }，搭電梯或走樓梯時才有。
const leave = (map, rec, side, now, ride = {}) => ({ map, rec: { ...rec, leg: { out: rec.heading + side, since: now, ...ride } }, added: [] });

// 把剛走完的一段接到 id，抵達時面向 heading。
function join(map, way, id, heading, now, added = []) {
  const wayId = newId('w', now), { from, leg, sec } = way;
  const value = { a: from, b: id, out: leg.out, in: heading, sec, ...(leg.by ? { by: leg.by } : {}) };
  return { map: write(map, 'ways', wayId, value, now), rec: { at: id, heading }, added: [...added, wayId] };
}

// 站在記過的地方，但不知道自己面向哪裡：請他說旁邊那個地點在哪一邊。
function ask(map, id, way) {
  const near = exits(map, id).sort((a, b) => Boolean(a.by) - Boolean(b.by) || a.sec - b.sec)[0];
  return { map, rec: { at: way?.from ?? id, heading: null, ask: { to: id, near: near.to, by: near.by, out: near.out, way } }, added: [] };
}

// 走到了。target 是 { id }（記過的地方）或 { name }（新的地方）。
function arrive(map, rec, target, now) {
  const { at, leg } = rec, sec = Math.round(Math.min(600, Math.max(5, (now - leg.since) / 1000)));
  const way = { from: at, leg, sec };
  // 出電梯是背對電梯，手扶梯則是繼續往前。
  const heading = leg.by && leg.by !== '手扶梯' ? leg.out + 180 : leg.out;
  if (target.id) {
    const known = exits(map, at).find((e) => e.to === target.id && turn(e.out, leg.out) === 0 && e.by === leg.by);
    if (known) return { map, rec: { at: target.id, heading: known.in }, added: [] };
    return exits(map, target.id).length ? ask(map, target.id, way) : join(map, way, target.id, heading, now);
  }
  const id = newId('p', now), place = { name: target.name, floor: leg.floor ?? map.places[at].floor, made: now };
  return join(write(map, 'places', id, place, now), way, id, heading, now, [id]);
}

// 回答 ask：旁邊那個地點在我的 side 這一邊。
function answer(map, rec, side, now) {
  const { to, out, way } = rec.ask, heading = out - side;
  return way ? join(map, way, to, heading, now) : { map, rec: { at: to, heading }, added: [] };
}

// 剛沿著記過的路走回某個地方，所以知道面向哪裡。兩邊的路還沒接起來就改用問的。
function jump(map, rec, id) {
  const path = rec?.at ? findPath(map, rec.at, id) : null;
  if (!path) return stand(map, id);
  return { map, rec: { at: id, heading: path.length ? path.at(-1).in : rec.heading }, added: [] };
}

// 直接站到某個地方，不知道面向哪裡（隔一段時間再接著記，或畫面上的方向跟現場不合）。
const stand = (map, id) => (exits(map, id).length ? ask(map, id) : { map, rec: { at: id, heading: 0 }, added: [] });

// 刪掉的編號留在 gone，別的裝置同步時才不會又加回來。
function discard(map, ids) {
  const keep = (items) => Object.fromEntries(Object.entries(items).filter(([id]) => !ids.includes(id)));
  return { places: keep(map.places), ways: keep(map.ways), gone: { ...map.gone, ...Object.fromEntries(ids.map((id) => [id, true])) } };
}

const waysAt = (map, id) => Object.keys(map.ways).filter((way) => map.ways[way].a === id || map.ways[way].b === id);
const removePlace = (map, id) => discard(map, [id, ...waysAt(map, id)]);
const renamePlace = (map, id, name, now) => write(map, 'places', id, { ...map.places[id], name }, now);

// 合併兩份路線：每一筆取比較新的，刪掉的不再出現，少了一端的路也拿掉。
function merge(one, two) {
  const gone = { ...one.gone, ...two.gone };
  const newest = (kind) => Object.fromEntries([...new Set([...Object.keys(one[kind]), ...Object.keys(two[kind])])]
    .filter((id) => !gone[id])
    .map((id) => { const a = one[kind][id], b = two[kind][id]; return [id, !a || b?.t > a.t ? b : a]; }));
  const places = newest('places');
  const ways = Object.fromEntries(Object.entries(newest('ways')).filter(([, way]) => places[way.a] && places[way.b]));
  return { places, ways, gone };
}

// mine 裡有 theirs 還沒收到的東西。
const hasNews = (mine, theirs) => ['places', 'ways'].some((kind) => Object.entries(mine[kind]).some(([id, item]) => !(theirs[kind][id]?.t >= item.t)))
  || Object.keys(mine.gone).some((id) => !theirs.gone[id]);
