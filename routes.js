// 走過一趟記下來的院內路線，病人一打開就有。目前還沒有人走過，所以是空的。
// 走完傳來的檔案，用 tools/import.cjs 放進來。照片在 photos/，檔名就是編號；使用者同意公開以後，.gitignore 才加上 !/photos/。
const ROUTES = { places: {}, ways: {}, photos: {}, gone: {} };
