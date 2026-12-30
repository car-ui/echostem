import { openDB, type IDBPDatabase } from 'idb';
import type { ChapterPack } from '../types/stem';

const DB_NAME = 'echostem-offline-db';
const DB_VERSION = 1;
const PACK_STORE = 'chapter_packs';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(PACK_STORE)) {
          db.createObjectStore(PACK_STORE, { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function cacheChapterPacks(packs: ChapterPack[]): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction(PACK_STORE, 'readwrite');
    for (const pack of packs) {
      await tx.store.put(pack);
    }
    await tx.done;
  } catch {
    // Graceful no-op in restricted browser contexts
  }
}

export async function loadCachedChapterPacks(): Promise<ChapterPack[]> {
  try {
    const db = await getDb();
    return (await db.getAll(PACK_STORE)) as ChapterPack[];
  } catch {
    return [];
  }
}

export async function saveSingleCachedPack(pack: ChapterPack): Promise<void> {
  const db = await getDb();
  await db.put(PACK_STORE, pack);
}

export async function getSingleCachedPack(packId: string): Promise<ChapterPack | null> {
  try {
    const db = await getDb();
    return ((await db.get(PACK_STORE, packId)) as ChapterPack | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function deleteCachedPack(packId: string): Promise<void> {
  const db = await getDb();
  await db.delete(PACK_STORE, packId);
}
