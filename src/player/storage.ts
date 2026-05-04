import type { Track, Playlist, LyricLine } from "./types";

const DB_NAME = "music-player";
const DB_VERSION = 2;
const TRACKS_STORE = "tracks";
const AUDIO_STORE = "audio";
const PLAYLISTS_STORE = "playlists";
const FAVORITES_STORE = "favorites";
const LYRICS_STORE = "lyrics";

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TRACKS_STORE)) {
        db.createObjectStore(TRACKS_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(PLAYLISTS_STORE)) {
        db.createObjectStore(PLAYLISTS_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(FAVORITES_STORE)) {
        db.createObjectStore(FAVORITES_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(LYRICS_STORE)) {
        db.createObjectStore(LYRICS_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// ── Tracks ──

export async function saveTrack(track: Track, audioBlob?: Blob): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([TRACKS_STORE, AUDIO_STORE], "readwrite");
  tx.objectStore(TRACKS_STORE).put({
    id: track.id,
    title: track.title,
    artist: track.artist,
    duration: track.duration,
    source: track.source,
    url: track.url,
  });
  if (audioBlob) {
    tx.objectStore(AUDIO_STORE).put({ id: track.id, blob: audioBlob });
  }
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllTracks(): Promise<Track[]> {
  const db = await openDB();
  const tx = db.transaction(TRACKS_STORE, "readonly");
  const store = tx.objectStore(TRACKS_STORE);
  const req = store.getAll();
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteTrack(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([TRACKS_STORE, AUDIO_STORE], "readwrite");
  tx.objectStore(TRACKS_STORE).delete(id);
  tx.objectStore(AUDIO_STORE).delete(id);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAudioBlob(id: string): Promise<Blob | null> {
  const db = await openDB();
  const tx = db.transaction(AUDIO_STORE, "readonly");
  const store = tx.objectStore(AUDIO_STORE);
  const req = store.get(id);
  return new Promise((resolve, reject) => {
    req.onsuccess = () => {
      const result = req.result;
      resolve(result ? result.blob : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function clearAllTracks(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([TRACKS_STORE, AUDIO_STORE], "readwrite");
  tx.objectStore(TRACKS_STORE).clear();
  tx.objectStore(AUDIO_STORE).clear();
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ── Playlists (歌单) ──

export async function savePlaylist(playlist: Playlist): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(PLAYLISTS_STORE, "readwrite");
  tx.objectStore(PLAYLISTS_STORE).put(playlist);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllPlaylists(): Promise<Playlist[]> {
  const db = await openDB();
  const tx = db.transaction(PLAYLISTS_STORE, "readonly");
  const req = tx.objectStore(PLAYLISTS_STORE).getAll();
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function deletePlaylist(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(PLAYLISTS_STORE, "readwrite");
  tx.objectStore(PLAYLISTS_STORE).delete(id);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ── Favorites ──

export async function saveFavorite(track: Track): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(FAVORITES_STORE, "readwrite");
  tx.objectStore(FAVORITES_STORE).put({ id: track.id, track, addedAt: Date.now() });
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteFavorite(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(FAVORITES_STORE, "readwrite");
  tx.objectStore(FAVORITES_STORE).delete(id);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllFavorites(): Promise<Track[]> {
  const db = await openDB();
  const tx = db.transaction(FAVORITES_STORE, "readonly");
  const req = tx.objectStore(FAVORITES_STORE).getAll();
  return new Promise((resolve, reject) => {
    req.onsuccess = () => {
      const results = req.result;
      resolve(results.map((r: { id: string; track: Track }) => r.track));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function isFavorite(id: string): Promise<boolean> {
  const db = await openDB();
  const tx = db.transaction(FAVORITES_STORE, "readonly");
  const req = tx.objectStore(FAVORITES_STORE).get(id);
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(!!req.result);
    req.onerror = () => reject(req.error);
  });
}

// ── Lyrics Cache ──

export async function saveLyrics(
  trackId: string,
  lines: LyricLine[],
  tlyric?: string,
): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(LYRICS_STORE, "readwrite");
  tx.objectStore(LYRICS_STORE).put({ id: trackId, lines, tlyric, cachedAt: Date.now() });
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadLyrics(trackId: string): Promise<{
  lines: LyricLine[];
  tlyric?: string;
} | null> {
  const db = await openDB();
  const tx = db.transaction(LYRICS_STORE, "readonly");
  const req = tx.objectStore(LYRICS_STORE).get(trackId);
  return new Promise((resolve, reject) => {
    req.onsuccess = () => {
      const result = req.result;
      if (result) {
        resolve({ lines: result.lines, tlyric: result.tlyric });
      } else {
        resolve(null);
      }
    };
    req.onerror = () => reject(req.error);
  });
}
