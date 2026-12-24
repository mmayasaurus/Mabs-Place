import { openDB, type IDBPDatabase } from 'idb';

export type CacheStoreName =
  | 'lists'
  | 'list_items'
  | 'bulletin_notes'
  | 'countdowns'
  | 'mabel_care_logs'
  | 'calendar_events'
  | 'chat_messages';

export const CACHE_STORE_NAMES: readonly CacheStoreName[] = [
  'lists',
  'list_items',
  'bulletin_notes',
  'countdowns',
  'mabel_care_logs',
  'calendar_events',
  'chat_messages',
];

export const MUTATION_QUEUE_STORE = 'mutation_queue' as const;
export const DEAD_LETTER_STORE = 'dead_letter_queue' as const;
export const MUTATION_ENTITY_RECORD_INDEX = 'by-entity-record' as const;
export const MABS_DB_NAME = 'mabs-place-offline';
export const MABS_DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase> | null = null;

export function openMabsDb(): Promise<IDBPDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
  }

  if (!dbPromise) {
    dbPromise = openDB(MABS_DB_NAME, MABS_DB_VERSION, {
      upgrade(db) {
        for (const storeName of CACHE_STORE_NAMES) {
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName, { keyPath: 'id' });
          }
        }

        if (!db.objectStoreNames.contains(MUTATION_QUEUE_STORE)) {
          const queueStore = db.createObjectStore(MUTATION_QUEUE_STORE, {
            keyPath: 'id',
          });
          queueStore.createIndex(MUTATION_ENTITY_RECORD_INDEX, [
            'entity',
            'recordId',
          ]);
        }

        if (!db.objectStoreNames.contains(DEAD_LETTER_STORE)) {
          db.createObjectStore(DEAD_LETTER_STORE, {
            keyPath: 'id',
          });
        }
      },
      blocking() {
        const pending = dbPromise;
        dbPromise = null;
        if (pending) {
          void pending.then((db) => db.close()).catch(() => {});
        }
      },
      terminated() {
        dbPromise = null;
      },
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }

  return dbPromise;
}

export async function closeMabsDb(): Promise<void> {
  if (!dbPromise) return;
  const pending = dbPromise;
  dbPromise = null;
  try {
    const db = await pending;
    db.close();
  } catch {
    // Ignore close errors if the open itself failed.
  }
}

export async function clearAllOfflineData(): Promise<void> {
  await closeMabsDb();
  if (typeof indexedDB === 'undefined') return;

  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = setTimeout(done, 2000);
    try {
      const request = indexedDB.deleteDatabase(MABS_DB_NAME);
      request.onsuccess = () => {
        clearTimeout(timer);
        done();
      };
      request.onerror = () => {
        clearTimeout(timer);
        done();
      };
      request.onblocked = () => {
        clearTimeout(timer);
        done();
      };
    } catch {
      clearTimeout(timer);
      done();
    }
  });
}
