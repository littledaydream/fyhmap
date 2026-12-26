// 存檔。看診資料只存在這支手機；路線另外存到這個頁面的資料庫，換一台裝置也看得到。
const load = (name) => { try { return JSON.parse(localStorage.getItem(`fyhmap.${name}`)); } catch { return null; } };
function save(name, value) {
  try {
    if (value === null) localStorage.removeItem(`fyhmap.${name}`);
    else localStorage.setItem(`fyhmap.${name}`, JSON.stringify(value));
  } catch { /* 瀏覽器不給存就只留在記憶體 */ }
}

// 照片太大，localStorage 放不下，改放 IndexedDB。存的是 data: 網址，拿出來就能顯示。
// 每次都重新打開：iPhone 鎖過螢幕之後，之前打開的常常已經斷線。
const shelf = (() => {
  const open = () => new Promise((resolve, reject) => {
    const request = indexedDB.open('fyhmap', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('photos');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  async function use(mode, work) {
    const base = await open();
    try {
      return await new Promise((resolve, reject) => {
        const deal = base.transaction('photos', mode), result = work(deal.objectStore('photos'));
        deal.oncomplete = () => resolve(result); // 等真的寫進去才算數
        deal.onabort = deal.onerror = () => reject(deal.error);
      });
    } finally { base.close(); }
  }
  return {
    async all() {
      const { ids, data } = await use('readonly', (photos) => ({ ids: photos.getAllKeys(), data: photos.getAll() }));
      return Object.fromEntries(ids.result.map((id, i) => [id, data.result[i]]));
    },
    put: (id, data) => use('readwrite', (photos) => { photos.put(data, id); }),
    drop: (ids) => use('readwrite', (photos) => { for (const id of ids) photos.delete(id); }),
  };
})();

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
