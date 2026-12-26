// 存檔。看診資料只存在這支手機；路線另外存到這個頁面的資料庫，換一台裝置也看得到。
const load = (name) => { try { return JSON.parse(localStorage.getItem(`fyhmap.${name}`)); } catch { return null; } };
function save(name, value) {
  try {
    if (value === null) localStorage.removeItem(`fyhmap.${name}`);
    else localStorage.setItem(`fyhmap.${name}`, JSON.stringify(value));
  } catch { /* 瀏覽器不給存就只留在記憶體 */ }
}

// mine() 給目前的路線，receive(路線) 收到雲端的路線，report(狀態) 更新畫面上的存檔說明。
// 回傳 push()：路線有變動時呼叫，一次只送一份，沒變就不送。
function syncRoutes({ mine, receive, report }) {
  let doc = null, theirs = null, sending = false;

  async function push() {
    if (!theirs || sending) return;
    const body = mine();
    if (!hasNews(body, theirs)) return report('synced');
    sending = true;
    try {
      await doc.set(body);
      theirs = body;
    } catch {
      sending = false;
      report('failed');
      setTimeout(push, 15000);
      return;
    }
    sending = false;
    push(); // 送的時候又記了新的一段
  }

  (async () => {
    const db = await window.claude?.use?.('db');
    if (!db) return;
    doc = db.doc('maps/routes');
    const slow = setTimeout(() => report('failed'), 10000);
    doc.onSnapshot((snap) => {
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return; // 還沒跟雲端確認過，不能拿來比
      clearTimeout(slow);
      theirs = { ...noMap(), ...snap.data() };
      receive(theirs);
      push();
    }, () => { clearTimeout(slow); theirs = null; report('failed'); });
  })().catch(() => report('failed'));

  return push;
}
