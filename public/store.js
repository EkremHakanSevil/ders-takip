// Kayitlarin cihazdaki kopyasi. Ekran hep buradan okur; sunucuyla esitleme arkada olur.

const KEY = "ders-takip";
const MAX_CHANGES = 500;

/**
 * @param {{ storage: Pick<Storage, "getItem" | "setItem">, send: (body: object) => Promise<any>, now?: () => number }} deps
 */
export function createStore({ storage, send, now = Date.now }) {
  const empty = () => ({ username: null, signedIn: false, cursor: 0, records: {}, dirty: {} });
  let data = JSON.parse(storage.getItem(KEY) ?? "null") ?? empty();
  let running = null;
  const save = () => storage.setItem(KEY, JSON.stringify(data));

  async function exchange() {
    let changed = false;
    do {
      const mine = data;
      const sent = Object.keys(mine.dirty).slice(0, MAX_CHANGES).map((key) => ({ key, value: mine.records[key].value, at: mine.records[key].at }));
      const res = await send({ since: mine.cursor, changes: sent });
      if (mine !== data) return changed; // Bu sirada baska hesaba gecildi
      for (const { key, at } of sent) if (data.records[key].at === at) delete data.dirty[key];
      for (const { key, value, at } of res.changes) {
        if (data.dirty[key]) continue; // Yanit beklenirken degisti, birazdan gonderilecek
        if (JSON.stringify(data.records[key]?.value) !== JSON.stringify(value)) changed = true;
        data.records[key] = { value, at };
      }
      data.cursor = res.cursor;
      save();
    } while (Object.keys(data.dirty).length);
    return changed;
  }

  return {
    username: () => (data.signedIn ? data.username : null),
    waiting: () => Object.keys(data.dirty).length,
    records: () => Object.fromEntries(Object.entries(data.records).map(([k, r]) => [k, r.value])),

    set(changes) {
      for (const [key, value] of Object.entries(changes)) {
        data.records[key] = { value, at: Math.max(now(), (data.records[key]?.at ?? 0) + 1) };
        data.dirty[key] = true;
      }
      save();
    },

    /** Ayni hesaba donulurse gonderilmemis cevaplar korunur. */
    signIn(username) {
      data = data.username === username ? { ...data, signedIn: true, cursor: 0 } : { ...empty(), username, signedIn: true };
      save();
    },
    signOut() {
      data = { ...data, signedIn: false };
      save();
    },
    forget() {
      data = empty();
      save();
    },

    /** Esitler; baska cihazdan yeni bir sey geldiyse true doner. */
    sync() {
      running ??= exchange().finally(() => (running = null));
      return running;
    },
  };
}
