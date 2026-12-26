// 記路線時拍的現場照片：拍完先縮小，走完連同路線包成一個檔案，傳到電腦。
const LONG_SIDE = 1280;

// 縮到長邊 1280。重新畫過一次，相機寫在照片裡的拍攝地點也跟著拿掉。
async function shrink(file) {
  const url = URL.createObjectURL(file), image = new Image();
  try {
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
    const { naturalWidth: width, naturalHeight: height } = image, scale = Math.min(1, LONG_SIDE / Math.max(width, height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(width * scale), height: Math.round(height * scale) });
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.75);
  } finally { URL.revokeObjectURL(url); }
}

// 包成一個網頁檔：打開就看得到照片；tools/import.cjs 從裡面把路線和照片拿出來。
function pack(map, pictures) {
  const shots = Object.entries(map.photos).filter(([id]) => pictures[id]).sort(([, a], [, b]) => a.t - b.t);
  const figures = shots.map(([id, { at }]) => `<figure><img id="${id}" src="${pictures[id]}" alt=""><figcaption>${esc(placeLabel(map.places[at]))}</figcaption></figure>`);
  return `<!DOCTYPE html><html lang="zh-Hant-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>看診路線</title>
<style>body{font:18px/1.6 system-ui;margin:24px}main{display:flex;flex-wrap:wrap;gap:16px}figure{margin:0;width:220px}img{width:100%}</style>
<h1>看診路線，${shots.length} 張照片</h1><p>這個檔案是給 Claude 的。已經在電腦上的話，跟 Claude 說「傳好了」就可以。</p>
<main>${figures.join('\n')}</main>
<script type="application/json" id="routes">${JSON.stringify(map).replaceAll('<', '\\u003c')}</script></html>`;
}
