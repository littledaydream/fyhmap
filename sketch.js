// 記下來的路線畫成示意圖，每層樓一張。長度照走的秒數，不是真的比例。
const SKETCH_FONT = 14;

// 從起點把每個地點放到平面上，(0,0) 往上是起點的正前方。同一層樓太靠近的就把路拉長一點。
function placeSpots(map) {
  const spots = {}, floorOf = (id) => map.places[id].floor;
  let shift = 0;
  for (const { id: root } of placesInOrder(map)) {
    if (spots[root]) continue;
    spots[root] = [shift, 0];
    for (const queue = [root]; queue.length;) {
      const id = queue.shift(), [x, y] = spots[id];
      for (const { to, out, sec, by } of exits(map, id)) {
        if (spots[to]) continue;
        const angle = (out * Math.PI) / 180, across = Math.abs(Math.sin(angle));
        const reach = (length) => [Math.round(x + Math.sin(angle) * length), Math.round(y - Math.cos(angle) * length)];
        const crowded = ([px, py]) => Object.entries(spots).some(([other, [ox, oy]]) => floorOf(other) === floorOf(to) && Math.abs(ox - px) < 60 && Math.abs(oy - py) < 30);
        let length = by ? 0 : Math.min(150, Math.max(46 + across * 50, sec * 4));
        while (!by && length < 500 && crowded(reach(length))) length += 34;
        spots[to] = reach(length);
        queue.push(to);
      }
    }
    shift = Math.max(...Object.values(spots).map(([x]) => x)) + 170; // 還沒接起來的路線畫在旁邊
  }
  return spots;
}

// 標籤放在沒有路的那一邊。
function labelSide(map, id) {
  const used = exits(map, id).filter((e) => !e.by).map((e) => turn(0, e.out));
  const free = (...angles) => !angles.some((angle) => used.includes(angle));
  if (free(90, 45, 135)) return 'right';
  if (free(-90, -45, -135)) return 'left';
  return free(-180) ? 'below' : free(0) ? 'above' : 'corner';
}

// me 是記錄的人 { at, heading }；trail 是要特別標出來的路（findPath 的結果）。
function sketch(map, me = null, trail = []) {
  const spots = placeSpots(map), places = placesInOrder(map), floors = [...new Set(places.map((p) => p.floor))].sort((a, b) => b - a);
  const hot = new Set(trail.flatMap((leg) => [`${leg.from} ${leg.to}`, `${leg.to} ${leg.from}`]));
  return floors.map((floor) => {
    const here = places.filter((p) => p.floor === floor), boxes = [];
    const nodes = here.map(({ id, name }) => {
      const [x, y] = spots[id], side = labelSide(map, id), width = wide(name) * SKETCH_FONT;
      const [tx, ty, anchor] = { right: [x + 14, y + 5, 'start'], left: [x - 14, y + 5, 'end'], below: [x, y + 27, 'middle'], above: [x, y - 16, 'middle'], corner: [x + 12, y + 24, 'start'] }[side];
      const left = anchor === 'start' ? tx : anchor === 'end' ? tx - width : tx - width / 2;
      boxes.push([Math.min(left, x - 14), Math.min(y, ty) - 14, Math.max(left + width, x + 14), Math.max(y, ty) + 14]);
      const lift = exits(map, id).find((e) => e.by);
      return `<g><circle cx="${x}" cy="${y}" r="7" class="${lift ? 'spot lift' : 'spot'}"/><text x="${tx}" y="${ty}" text-anchor="${anchor}">${esc(name)}</text></g>`;
    });
    const lines = Object.values(map.ways).filter((way) => !way.by && map.places[way.a].floor === floor && map.places[way.b].floor === floor)
      .map((way) => `<path d="M${spots[way.a].join(' ')}L${spots[way.b].join(' ')}" class="${hot.has(`${way.a} ${way.b}`) ? 'way hot' : 'way'}"/>`);
    const x1 = Math.min(...boxes.map((b) => b[0])) - 4, y1 = Math.min(...boxes.map((b) => b[1])) - 4;
    const w = Math.max(...boxes.map((b) => b[2])) + 4 - x1, h = Math.max(...boxes.map((b) => b[3])) + 4 - y1;
    const person = me && map.places[me.at]?.floor === floor
      ? `<g class="person" transform="translate(${spots[me.at].join(' ')}) rotate(${me.heading ?? 0})"><circle r="11"/>${me.heading === null ? '' : '<path d="M0 -7 5 4H-5Z"/>'}</g>` : '';
    return `<figure><figcaption>${floorName(floor)}</figcaption><div class="scroll"><svg viewBox="${x1} ${y1} ${w} ${h}" style="max-width:${w}px;min-width:${Math.round(w * 0.75)}px" role="img" aria-label="${floorName(floor)}的路線示意圖，有${esc(here.map((p) => p.name).join('、'))}">${lines.join('')}${nodes.join('')}${person}</svg></div></figure>`;
  }).join('');
}
