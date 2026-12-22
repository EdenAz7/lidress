// A dress that is still being filled in is kept on this device, photos included, so a call, a full
// battery or a phone that closed the page while the camera was open doesn't lose it.
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('lidress', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('drafts');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function run(mode, fn) {
  try {
    const db = await open();
    return await new Promise((res, rej) => {
      const tx = db.transaction('drafts', mode);
      const req = fn(tx.objectStore('drafts'));
      tx.oncomplete = () => { db.close(); res(req.result); };
      tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
    });
  } catch { return undefined; }   // private mode or a full device: the form works, just without the copy
}
export const readDraft = (key) => run('readonly', (s) => s.get(key));
export const writeDraft = (key, value) => run('readwrite', (s) => s.put(value, key));
export const clearDraft = (key) => run('readwrite', (s) => s.delete(key));
