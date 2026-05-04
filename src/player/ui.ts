import type { Track, RepeatMode, Playlist, LyricLine } from "./types";
import { AudioEngine } from "./engine";
import {
  saveTrack,
  deleteTrack,
  loadAllTracks,
  clearAllTracks,
  savePlaylist,
  loadAllPlaylists,
  deletePlaylist,
  saveFavorite,
  deleteFavorite,
  loadAllFavorites,
  isFavorite,
  saveLyrics,
  loadLyrics,
} from "./storage";
import { setToken, tracksApi, musicApi, type ServerTrack, type MusicSearchResult } from "../api";

function formatTime(s: number): string {
  if (!isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

function generateId(): string {
  return `track_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function parseLRC(lrc: string): LyricLine[] {
  const lines = lrc.split("\n");
  const result: LyricLine[] = [];
  for (const line of lines) {
    const match = line.match(/\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]/);
    if (match) {
      const min = parseInt(match[1]);
      const sec = parseInt(match[2]);
      const ms = match[3] ? parseInt(match[3].padEnd(3, "0")) : 0;
      const time = min * 60 + sec + ms / 1000;
      const text = line.replace(/\[.*?\]/g, "").trim();
      if (text) result.push({ time, text });
    }
  }
  return result.sort((a, b) => a.time - b.time);
}

export class MusicPlayerUI {
  private engine: AudioEngine;
  private container: HTMLElement;
  private draggedIndex: number | null = null;
  private username: string | null;
  private lyrics: LyricLine[] = [];
  private currentFavorited = false;

  constructor(container: HTMLElement, username: string | null = null) {
    this.engine = new AudioEngine();
    this.container = container;
    this.username = username;
  }

  async init(): Promise<void> {
    this.render();
    this.bindEvents();
    const tracks = await loadAllTracks();
    this.engine.setTracks(tracks);
    this.engine.onChange(() => this.syncUI());
    this.syncUI();
  }

  // ══════════════════════════════════════════
  //  Render
  // ══════════════════════════════════════════

  private render(): void {
    const userBadge = this.username
      ? `<span class="mp-user-name">${escapeHtml(this.username)}</span>
         <span class="mp-sync-status synced" id="sync-status" title="Synced">✓</span>
         <button class="mp-btn mp-btn-ghost mp-btn-logout" id="btn-logout">Logout</button>`
      : "";

    this.container.innerHTML = `
      <div class="mp-app">
        <div class="mp-ambiance"></div>

        <header class="mp-topbar">
          <div class="mp-logo">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="18" r="4"/><circle cx="18" cy="17" r="3"/><path d="M13 4v12.5"/><path d="M22 4h-9l-2-2H6a2 2 0 0 0-2 2v12"/><path d="M9 14V5.5l7-3V16"/></svg>
            <span>Vinyl</span>
          </div>
          <div class="mp-topbar-right">
            ${userBadge}
            <button class="mp-btn-icon mp-btn-playlist" id="btn-playlist-toggle" title="Library">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
              <span class="mp-track-badge" id="track-count">0</span>
            </button>
          </div>
        </header>

        <main class="mp-main">
          <div class="mp-stage">
            <div class="mp-tonearm" id="tonearm">
              <div class="mp-tonearm-base"></div>
              <div class="mp-tonearm-arm"></div>
              <div class="mp-tonearm-head"></div>
            </div>
            <div class="mp-visualizer idle" id="visualizer">
              <div class="mp-vinyl-disc">
                <div class="mp-vinyl-label">
                  <svg class="mp-visualizer-icon" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="18" r="4"/><circle cx="18" cy="17" r="3"/><path d="M13 4v12.5"/><path d="M22 4h-9l-2-2H6a2 2 0 0 0-2 2v12"/><path d="M9 14V5.5l7-3V16"/></svg>
                </div>
              </div>
            </div>
          </div>

          <div class="mp-track-info">
            <div class="mp-track-title-row">
              <h1 class="mp-track-title" id="track-title">No Track Selected</h1>
              <button class="mp-btn-favorite" id="btn-favorite" title="Favorite">
                <svg id="icon-fav-empty" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
                <svg id="icon-fav-filled" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:none;color:var(--accent)"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
              </button>
            </div>
            <p class="mp-track-artist" id="track-artist">Open your library to add music</p>
          </div>

          <div class="mp-lyrics-panel" id="lyrics-panel" style="display:none">
            <div class="mp-lyrics-scroll" id="lyrics-scroll">
              <p class="mp-lyrics-empty" id="lyrics-empty">Loading lyrics...</p>
            </div>
          </div>

          <div class="mp-progress-area">
            <span class="mp-time" id="time-current">0:00</span>
            <div class="mp-progress-bar" id="progress-bar">
              <div class="mp-progress-fill" id="progress-fill"></div>
              <div class="mp-progress-thumb" id="progress-thumb"></div>
            </div>
            <span class="mp-time" id="time-total">0:00</span>
          </div>

          <div class="mp-controls">
            <button class="mp-ctrl-btn" id="btn-shuffle" title="Shuffle">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>
            </button>
            <button class="mp-ctrl-btn" id="btn-prev" title="Previous">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/></svg>
            </button>
            <button class="mp-ctrl-btn mp-btn-play" id="btn-play" title="Play / Pause">
              <svg id="icon-play" width="32" height="32" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="5 3 19 12 5 21 5 3"/></svg>
              <svg id="icon-pause" width="32" height="32" viewBox="0 0 24 24" fill="currentColor" stroke="none" style="display:none"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
            </button>
            <button class="mp-ctrl-btn" id="btn-next" title="Next">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>
            </button>
            <button class="mp-ctrl-btn" id="btn-repeat" title="Repeat Mode">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
              <span class="mp-repeat-badge" id="repeat-badge"></span>
            </button>
            <button class="mp-ctrl-btn" id="btn-lyrics" title="Lyrics">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4"/><path d="M14 2v4h4"/><path d="M3 15h6"/><path d="M3 18h6"/><path d="M3 11h10"/></svg>
            </button>
          </div>

          <div class="mp-volume-area">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" id="volume-icon"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14" id="vol-wave-1"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07" id="vol-wave-2"/></svg>
            <input type="range" class="mp-volume-slider" id="volume-slider" min="0" max="100" value="80" title="Volume" />
          </div>
        </main>

        <div class="mp-overlay" id="playlist-overlay">
          <div class="mp-overlay-backdrop" id="overlay-backdrop"></div>
          <div class="mp-overlay-panel">
            <div class="mp-overlay-header">
              <h2 id="overlay-title">Library</h2>
              <button class="mp-btn-icon" id="btn-close-overlay" title="Close">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <div class="mp-overlay-tabs">
              <button class="mp-overlay-tab active" data-tab="queue">Queue</button>
              <button class="mp-overlay-tab" data-tab="playlists">Playlists</button>
              <button class="mp-overlay-tab" data-tab="favorites">Favorites</button>
            </div>

            <div class="mp-tab-panel" id="tab-queue">
              <div class="mp-overlay-search">
                <svg class="mp-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <input type="text" class="mp-input mp-search-input-inline" id="search-input" placeholder="Search music..." autocomplete="off" />
              </div>
              <div class="mp-search-tabs">
                <button class="mp-search-tab active" data-platform="netease">NetEase</button>
                <button class="mp-search-tab" data-platform="tencent">QQ</button>
                <button class="mp-search-tab" data-platform="kugou">Kugou</button>
                <button class="mp-search-tab" data-platform="kuwo">Kuwo</button>
                <button class="mp-search-tab" data-platform="baidu">Baidu</button>
                <button class="mp-search-tab" data-platform="all">All</button>
              </div>
              <div class="mp-overlay-actions">
                <button class="mp-btn mp-btn-outline" id="btn-add-url">+ URL</button>
                <button class="mp-btn mp-btn-outline" id="btn-add-file">+ Files</button>
                <button class="mp-btn mp-btn-ghost" id="btn-clear-all">Clear</button>
              </div>
              <div class="mp-overlay-content">
                <div class="mp-search-results" id="search-results" style="display:none"></div>
                <div class="mp-playlist" id="playlist"></div>
                <div class="mp-drop-overlay" id="drop-overlay">Drop files to add</div>
              </div>
            </div>

            <div class="mp-tab-panel" id="tab-playlists" style="display:none">
              <div class="mp-overlay-content" id="playlists-list"></div>
              <div class="mp-overlay-actions">
                <button class="mp-btn mp-btn-primary" id="btn-save-playlist">Save Queue as Playlist</button>
              </div>
            </div>

            <div class="mp-tab-panel" id="tab-favorites" style="display:none">
              <div class="mp-overlay-content" id="favorites-list"></div>
            </div>
          </div>
        </div>

        <dialog class="mp-dialog" id="dialog-url">
          <h3>Add URL</h3>
          <form method="dialog" id="form-url">
            <input type="url" class="mp-input" id="input-url" placeholder="Audio file URL (.mp3 / .ogg / .wav)" required />
            <input type="text" class="mp-input" id="input-url-title" placeholder="Title (optional)" />
            <input type="text" class="mp-input" id="input-url-artist" placeholder="Artist (optional)" />
            <div class="mp-dialog-actions">
              <button type="button" class="mp-btn mp-btn-ghost" id="btn-cancel-url">Cancel</button>
              <button type="submit" class="mp-btn mp-btn-primary">Add</button>
            </div>
          </form>
        </dialog>

        <dialog class="mp-dialog" id="dialog-playlist-name">
          <h3>Save Playlist</h3>
          <form method="dialog" id="form-playlist-name">
            <input type="text" class="mp-input" id="input-playlist-name" placeholder="Playlist name..." required />
            <div class="mp-dialog-actions">
              <button type="button" class="mp-btn mp-btn-ghost" id="btn-cancel-playlist-name">Cancel</button>
              <button type="submit" class="mp-btn mp-btn-primary">Save</button>
            </div>
          </form>
        </dialog>

        <input type="file" id="file-input" accept="audio/*" multiple hidden />
      </div>
    `;
  }

  // ══════════════════════════════════════════
  //  Events
  // ══════════════════════════════════════════

  private bindEvents(): void {
    // ── Play controls ──
    this.el("btn-play").addEventListener("click", () => this.engine.togglePlay());
    this.el("btn-prev").addEventListener("click", () => this.engine.prev());
    this.el("btn-next").addEventListener("click", () => this.engine.next());
    this.el("btn-shuffle").addEventListener("click", () => this.engine.toggleShuffle());
    this.el("btn-repeat").addEventListener("click", () => {
      const modes: RepeatMode[] = ["off", "one", "all"];
      const idx = modes.indexOf(this.engine.repeat);
      this.engine.setRepeat(modes[(idx + 1) % modes.length]);
    });

    // ── Lyrics toggle ──
    this.el("btn-lyrics").addEventListener("click", () => this.toggleLyrics());

    // ── Favorite ──
    this.el("btn-favorite").addEventListener("click", () => void this.toggleFavorite());

    // ── Progress bar ──
    const progressBar = this.el("progress-bar");
    progressBar.addEventListener("click", (e) => {
      const rect = progressBar.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / rect.width;
      this.engine.seek(ratio * this.engine.duration);
    });
    let seeking = false;
    const moveSeek = (e: MouseEvent) => {
      if (!seeking) return;
      const rect = progressBar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      this.el("progress-fill").style.width = `${ratio * 100}%`;
      this.el("progress-thumb").style.left = `${ratio * 100}%`;
    };
    progressBar.addEventListener("mousedown", (e) => {
      seeking = true;
      moveSeek(e);
    });
    document.addEventListener("mousemove", moveSeek);
    document.addEventListener("mouseup", (e) => {
      if (seeking) {
        seeking = false;
        const rect = progressBar.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        this.engine.seek(ratio * this.engine.duration);
      }
    });

    // ── Volume ──
    this.el("volume-slider").addEventListener("input", (e) => {
      const v = parseInt((e.target as HTMLInputElement).value) / 100;
      this.engine.setVolume(v);
    });
    this.el("volume-icon").addEventListener("click", () => this.engine.toggleMute());

    // ── Add URL dialog ──
    this.el("btn-add-url").addEventListener("click", () => {
      (this.el("dialog-url") as HTMLDialogElement).showModal();
    });
    this.el("btn-cancel-url").addEventListener("click", () => {
      (this.el("dialog-url") as HTMLDialogElement).close();
    });
    this.el("form-url").addEventListener("submit", (e) => {
      e.preventDefault();
      const url = (this.el("input-url") as HTMLInputElement).value.trim();
      const title = (this.el("input-url-title") as HTMLInputElement).value.trim();
      const artist = (this.el("input-url-artist") as HTMLInputElement).value.trim();
      if (!url) return;
      const track: Track = {
        id: generateId(),
        title: title || url.split("/").pop() || "Unknown Track",
        artist: artist || "Unknown Artist",
        duration: 0,
        source: "url",
        url,
      };
      this.engine.addTrack(track);
      saveTrack(track).catch(console.error);
      void this.syncAddToServer(track);
      (this.el("dialog-url") as HTMLDialogElement).close();
      (this.el("form-url") as HTMLFormElement).reset();
      this.renderPlaylist();
    });

    // ── Search ──
    this.el("search-input").addEventListener("keydown", (ev) => {
      if ((ev as KeyboardEvent).key === "Enter") {
        ev.preventDefault();
        void this.handleSearch();
      }
    });
    this.el("search-input").addEventListener("input", () => {
      const q = (this.el("search-input") as HTMLInputElement).value.trim();
      if (!q) {
        this.el("search-results").style.display = "none";
        this.el("playlist").style.display = "";
      }
    });
    this.container.querySelectorAll(".mp-search-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        this.container
          .querySelectorAll(".mp-search-tab")
          .forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        const q = (this.el("search-input") as HTMLInputElement).value.trim();
        if (q) void this.handleSearch();
      });
    });

    // ── Playlist overlay ──
    this.el("btn-playlist-toggle").addEventListener("click", () => this.openPlaylist());
    this.el("btn-close-overlay").addEventListener("click", () => this.closePlaylist());
    this.el("overlay-backdrop").addEventListener("click", () => this.closePlaylist());

    document.addEventListener("keydown", (e) => {
      const overlay = this.el("playlist-overlay");
      if (e.key === "Escape" && overlay.classList.contains("open")) {
        if (document.activeElement === this.el("search-input")) return;
        this.closePlaylist();
      }
    });

    // ── Overlay tabs ──
    this.container.querySelectorAll(".mp-overlay-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        const tabName = (tab as HTMLElement).dataset.tab!;
        this.switchTab(tabName);
      });
    });

    // ── Save playlist ──
    this.el("btn-save-playlist").addEventListener("click", () => {
      (this.el("dialog-playlist-name") as HTMLDialogElement).showModal();
    });
    this.el("btn-cancel-playlist-name").addEventListener("click", () => {
      (this.el("dialog-playlist-name") as HTMLDialogElement).close();
    });
    this.el("form-playlist-name").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = (this.el("input-playlist-name") as HTMLInputElement).value.trim();
      if (!name) return;
      void this.saveCurrentAsPlaylist(name);
      (this.el("dialog-playlist-name") as HTMLDialogElement).close();
      (this.el("form-playlist-name") as HTMLFormElement).reset();
    });

    // ── Add file ──
    this.el("btn-add-file").addEventListener("click", () => {
      this.el("file-input").click();
    });
    this.el("file-input").addEventListener("change", () => {
      const input = this.el("file-input") as HTMLInputElement;
      if (input.files) void this.handleFiles(input.files);
      input.value = "";
    });

    // ── Drag and drop ──
    const app = this.container.querySelector(".mp-app")!;
    app.addEventListener("dragover", (e) => {
      e.preventDefault();
      this.container.querySelector(".mp-overlay-panel")?.classList.add("drag-over");
    });
    app.addEventListener("dragleave", (e) => {
      if ((e as DragEvent).relatedTarget === null) {
        this.container.querySelector(".mp-overlay-panel")?.classList.remove("drag-over");
      }
    });
    app.addEventListener("drop", (ev: Event) => {
      ev.preventDefault();
      this.container.querySelector(".mp-overlay-panel")?.classList.remove("drag-over");
      const e = ev as DragEvent;
      if (e.dataTransfer?.files) void this.handleFiles(e.dataTransfer.files);
    });

    // ── Clear all ──
    this.el("btn-clear-all").addEventListener("click", async () => {
      if (!confirm("Clear the entire queue? Local files will also be removed.")) return;
      this.engine.setTracks([]);
      this.engine.pause();
      await clearAllTracks();
      this.renderPlaylist();
      this.syncUI();
    });

    // ── Keyboard shortcuts ──
    document.addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      switch (e.code) {
        case "Space":
          e.preventDefault();
          void this.engine.togglePlay();
          break;
        case "ArrowLeft":
          e.preventDefault();
          this.engine.seek(this.engine.currentTime - (e.ctrlKey ? 10 : 5));
          break;
        case "ArrowRight":
          e.preventDefault();
          this.engine.seek(this.engine.currentTime + (e.ctrlKey ? 10 : 5));
          break;
        case "ArrowUp":
          e.preventDefault();
          this.engine.setVolume(this.engine.volume + 0.05);
          break;
        case "ArrowDown":
          e.preventDefault();
          this.engine.setVolume(this.engine.volume - 0.05);
          break;
        case "KeyL":
          e.preventDefault();
          this.toggleLyrics();
          break;
      }
    });

    // ── Service Worker ──
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    // ── Logout ──
    const logoutBtn = this.container.querySelector("#btn-logout");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => this.handleLogout());
    }
  }

  // ══════════════════════════════════════════
  //  Playlist Overlay & Tabs
  // ══════════════════════════════════════════

  private openPlaylist(): void {
    const overlay = this.el("playlist-overlay");
    overlay.classList.add("open");
    this.renderPlaylist();
    this.switchTab("queue");
    setTimeout(() => (this.el("search-input") as HTMLInputElement).focus(), 200);
  }

  private closePlaylist(): void {
    const overlay = this.el("playlist-overlay");
    overlay.classList.remove("open");
  }

  private switchTab(tab: string): void {
    this.container.querySelectorAll(".mp-overlay-tab").forEach((t) => {
      t.classList.toggle("active", (t as HTMLElement).dataset.tab === tab);
    });

    this.el("tab-queue").style.display = tab === "queue" ? "" : "none";
    this.el("tab-playlists").style.display = tab === "playlists" ? "" : "none";
    this.el("tab-favorites").style.display = tab === "favorites" ? "" : "none";

    if (tab === "playlists") void this.renderPlaylists();
    if (tab === "favorites") void this.renderFavorites();
  }

  // ══════════════════════════════════════════
  //  Favorites
  // ══════════════════════════════════════════

  private async toggleFavorite(): Promise<void> {
    const track = this.engine.currentTrack;
    if (!track) return;
    if (this.currentFavorited) {
      await deleteFavorite(track.id);
      this.currentFavorited = false;
    } else {
      await saveFavorite(track);
      this.currentFavorited = true;
    }
    this.updateFavoriteIcon();
  }

  private updateFavoriteIcon(): void {
    const emptyIcon = this.el("icon-fav-empty");
    const filledIcon = this.el("icon-fav-filled");
    emptyIcon.style.display = this.currentFavorited ? "none" : "";
    filledIcon.style.display = this.currentFavorited ? "" : "none";
  }

  private async renderFavorites(): Promise<void> {
    const container = this.el("favorites-list");
    const favorites = await loadAllFavorites();

    if (favorites.length === 0) {
      container.innerHTML =
        '<div class="mp-empty-state"><p>No favorites yet</p><span>Click the heart icon while playing a track to add it here</span></div>';
      return;
    }

    container.innerHTML = favorites
      .map(
        (t, i) => `
      <div class="mp-playlist-item" data-index="${i}">
        <span class="mp-pl-index">${i + 1}</span>
        <div class="mp-pl-info">
          <span class="mp-pl-title">${escapeHtml(t.title)}</span>
          <span class="mp-pl-artist">${escapeHtml(t.artist)}</span>
        </div>
        <button class="mp-pl-delete mp-fav-remove" data-fav-id="${escapeHtml(t.id)}" title="Remove from favorites" style="opacity:1">×</button>
      </div>`,
      )
      .join("");

    container.querySelectorAll(".mp-playlist-item").forEach((el) => {
      el.addEventListener("click", (e) => {
        const target = e.target as HTMLElement;
        if (target.closest(".mp-fav-remove")) return;
        const idx = parseInt((el as HTMLElement).dataset.index!);
        const track = favorites[idx];
        if (track) {
          this.engine.addTrack(track);
          saveTrack(track).catch(console.error);
          void this.syncAddToServer(track);
          this.renderPlaylist();
          const newIdx = this.engine.tracks.length - 1;
          void this.engine.loadTrack(newIdx).then(() => void this.engine.play());
        }
      });
    });

    container.querySelectorAll(".mp-fav-remove").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const id = (btn as HTMLElement).dataset.favId!;
        await deleteFavorite(id);
        if (this.engine.currentTrack?.id === id) {
          this.currentFavorited = false;
          this.updateFavoriteIcon();
        }
        void this.renderFavorites();
      });
    });
  }

  // ══════════════════════════════════════════
  //  Playlists (歌单)
  // ══════════════════════════════════════════

  private async saveCurrentAsPlaylist(name: string): Promise<void> {
    const tracks = this.engine.tracks;
    if (tracks.length === 0) return;
    const playlist: Playlist = {
      id: `pl_${Date.now()}`,
      name,
      tracks: [...tracks],
      createdAt: Date.now(),
    };
    await savePlaylist(playlist);
    void this.renderPlaylists();
  }

  private async renderPlaylists(): Promise<void> {
    const container = this.el("playlists-list");
    const playlists = await loadAllPlaylists();

    if (playlists.length === 0) {
      container.innerHTML =
        '<div class="mp-empty-state"><p>No saved playlists</p><span>Save your current queue as a playlist to see it here</span></div>';
      return;
    }

    container.innerHTML = playlists
      .map(
        (pl) => `
      <div class="mp-playlist-card" data-pl-id="${pl.id}">
        <div class="mp-playlist-card-info">
          <span class="mp-playlist-card-name">${escapeHtml(pl.name)}</span>
          <span class="mp-playlist-card-meta">${pl.tracks.length} tracks · ${new Date(pl.createdAt).toLocaleDateString()}</span>
        </div>
        <div class="mp-playlist-card-actions">
          <button class="mp-btn mp-btn-outline mp-pl-load" data-pl-id="${pl.id}">Load</button>
          <button class="mp-btn mp-btn-ghost mp-pl-delete-pl" data-pl-id="${pl.id}">Delete</button>
        </div>
      </div>`,
      )
      .join("");

    container.querySelectorAll(".mp-pl-load").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = (btn as HTMLElement).dataset.plId!;
        void this.loadPlaylistToQueue(id);
      });
    });

    container.querySelectorAll(".mp-pl-delete-pl").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const id = (btn as HTMLElement).dataset.plId!;
        await deletePlaylist(id);
        void this.renderPlaylists();
      });
    });
  }

  private async loadPlaylistToQueue(id: string): Promise<void> {
    const playlists = await loadAllPlaylists();
    const pl = playlists.find((p) => p.id === id);
    if (!pl) return;
    for (const track of pl.tracks) {
      this.engine.addTrack(track);
      saveTrack(track).catch(console.error);
    }
    this.renderPlaylist();
    this.switchTab("queue");
  }

  // ══════════════════════════════════════════
  //  Lyrics
  // ══════════════════════════════════════════

  private lyricsVisible = false;

  private toggleLyrics(): void {
    this.lyricsVisible = !this.lyricsVisible;
    const panel = this.el("lyrics-panel");
    const btn = this.el("btn-lyrics");

    if (this.lyricsVisible) {
      panel.style.display = "";
      btn.classList.add("active");
      void this.fetchAndShowLyrics();
    } else {
      panel.style.display = "none";
      btn.classList.remove("active");
    }
  }

  private async fetchAndShowLyrics(): Promise<void> {
    const track = this.engine.currentTrack;
    if (!track) {
      this.el("lyrics-empty").textContent = "No track selected";
      return;
    }

    this.el("lyrics-empty").textContent = "Loading lyrics...";
    this.el("lyrics-empty").style.display = "";

    // Check cache first
    const cached = await loadLyrics(track.id);
    if (cached) {
      this.lyrics = cached.lines;
      this.renderLyrics();
      return;
    }

    // Try to fetch from API if track is from a music platform
    const platformMatch = track.id.match(/^music_(\w+)_(.+)$/);
    if (platformMatch) {
      try {
        const [, platform, urlId] = platformMatch;
        const response = await musicApi.lyric(urlId, platform);
        if (response.lyric) {
          this.lyrics = parseLRC(response.lyric);
          await saveLyrics(track.id, this.lyrics, response.tlyric);
          this.renderLyrics();
          return;
        }
      } catch {
        // Fall through to no-lyrics state
      }
    }

    this.lyrics = [];
    this.el("lyrics-empty").textContent = "No lyrics available";
    this.el("lyrics-empty").style.display = "";
  }

  private renderLyrics(): void {
    const scroll = this.el("lyrics-scroll");
    this.el("lyrics-empty").style.display = "none";

    scroll.innerHTML = this.lyrics
      .map(
        (line, i) =>
          `<p class="mp-lyric-line" data-lyric-index="${i}" data-time="${line.time}">${escapeHtml(line.text)}</p>`,
      )
      .join("");

    this.updateLyricsHighlight();
  }

  private updateLyricsHighlight(): void {
    if (!this.lyricsVisible || this.lyrics.length === 0) return;

    const currentTime = this.engine.currentTime;
    const lines = this.container.querySelectorAll(".mp-lyric-line");
    let activeIdx = -1;

    for (let i = 0; i < this.lyrics.length; i++) {
      if (this.lyrics[i].time <= currentTime) {
        activeIdx = i;
      } else {
        break;
      }
    }

    lines.forEach((el, i) => {
      el.classList.toggle("active", i === activeIdx);
    });

    // Auto-scroll
    if (activeIdx >= 0) {
      const activeLine = lines[activeIdx] as HTMLElement;
      activeLine.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  // ══════════════════════════════════════════
  //  File Handling
  // ══════════════════════════════════════════

  private async handleFiles(files: FileList): Promise<void> {
    for (const file of files) {
      if (!file.type.startsWith("audio/")) continue;
      const track: Track = {
        id: generateId(),
        title: file.name.replace(/\.[^/.]+$/, ""),
        artist: "Local File",
        duration: 0,
        source: "local",
      };
      try {
        await saveTrack(track, file);
        this.engine.addTrack(track);
        void this.syncAddToServer(track);
      } catch (err) {
        console.error("Failed to save track:", err);
      }
    }
    this.renderPlaylist();
  }

  // ══════════════════════════════════════════
  //  Playlist / Queue Rendering
  // ══════════════════════════════════════════

  private renderPlaylist(): void {
    const list = this.el("playlist");
    const tracks = this.engine.tracks;
    const currentIdx = this.engine.currentIndex;

    list.innerHTML = tracks
      .map(
        (t, i) => `
      <div class="mp-playlist-item ${i === currentIdx ? "active" : ""}"
           data-index="${i}"
           draggable="true">
        <span class="mp-pl-index">${i + 1}</span>
        <div class="mp-pl-info">
          <span class="mp-pl-title">${escapeHtml(t.title)}</span>
          <span class="mp-pl-artist">${escapeHtml(t.artist)}</span>
        </div>
        <span class="mp-pl-duration">${t.duration > 0 ? formatTime(t.duration) : "--:--"}</span>
        <button class="mp-pl-delete" data-delete="${i}" title="Remove">×</button>
      </div>`,
      )
      .join("");

    list.querySelectorAll(".mp-playlist-item").forEach((el) => {
      el.addEventListener("click", (e) => {
        const target = e.target as HTMLElement;
        if (target.closest("[data-delete]")) return;
        const idx = parseInt((el as HTMLElement).dataset.index!);
        void this.engine.loadTrack(idx).then(() => void this.engine.play());
      });
    });

    list.querySelectorAll("[data-delete]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const idx = parseInt((btn as HTMLElement).dataset.delete!);
        const track = this.engine.tracks[idx];
        if (track) {
          await deleteTrack(track.id);
          void this.syncDeleteFromServer(track.id);
          await this.engine.removeTrack(idx);
          this.renderPlaylist();
        }
      });
    });

    list.querySelectorAll(".mp-playlist-item[draggable]").forEach((el) => {
      const htmlEl = el as HTMLElement;
      htmlEl.addEventListener("dragstart", (e) => {
        this.draggedIndex = parseInt(htmlEl.dataset.index!);
        htmlEl.classList.add("dragging");
        e.dataTransfer!.effectAllowed = "move";
      });
      htmlEl.addEventListener("dragend", () => {
        htmlEl.classList.remove("dragging");
        this.draggedIndex = null;
        list
          .querySelectorAll(".mp-playlist-item")
          .forEach((item) => item.classList.remove("drag-over-item"));
      });
      htmlEl.addEventListener("dragover", (e) => {
        e.preventDefault();
        e.dataTransfer!.dropEffect = "move";
        htmlEl.classList.add("drag-over-item");
      });
      htmlEl.addEventListener("dragleave", () => {
        htmlEl.classList.remove("drag-over-item");
      });
      htmlEl.addEventListener("drop", (e) => {
        e.preventDefault();
        htmlEl.classList.remove("drag-over-item");
        const targetIdx = parseInt(htmlEl.dataset.index!);
        if (this.draggedIndex !== null && this.draggedIndex !== targetIdx) {
          this.reorderTracks(this.draggedIndex, targetIdx);
        }
      });
    });
  }

  private reorderTracks(from: number, to: number): void {
    const tracks = [...this.engine.tracks];
    const [moved] = tracks.splice(from, 1);
    tracks.splice(to, 0, moved);
    this.engine.setTracks(tracks);
    this.renderPlaylist();
  }

  // ══════════════════════════════════════════
  //  Search
  // ══════════════════════════════════════════

  private async handleSearch(): Promise<void> {
    const input = this.el("search-input") as HTMLInputElement;
    const activeTab = this.container.querySelector(".mp-search-tab.active") as HTMLElement | null;
    const platform = activeTab?.dataset.platform || "netease";
    const q = input.value.trim();

    if (!q) return;

    const resultsEl = this.el("search-results");
    resultsEl.style.display = "";
    this.el("playlist").style.display = "none";
    resultsEl.innerHTML = `<div class="mp-search-empty">Searching...</div>`;

    try {
      const response = await musicApi.search(q, platform, 1);
      this.renderSearchResults(response.results);
    } catch (err) {
      console.error("Search failed:", err);
      resultsEl.innerHTML = `<div class="mp-search-empty">Search failed. Check your connection.</div>`;
    }
  }

  private renderSearchResults(results: MusicSearchResult[]): void {
    const container = this.el("search-results");

    if (results.length === 0) {
      container.innerHTML = `<div class="mp-search-empty">No results found</div>`;
      return;
    }

    container.innerHTML = results
      .map((r) => {
        const labels: Record<string, string> = {
          netease: "NetEase",
          tencent: "QQ",
          kugou: "Kugou",
          kuwo: "Kuwo",
          baidu: "Baidu",
        };
        const badge = labels[r.platform] || r.platform;
        const cls = `mp-platform-${r.platform}`;
        return `
      <div class="mp-search-item"
           data-url-id="${escapeHtml(r.urlId)}"
           data-platform="${escapeHtml(r.platform)}"
           data-title="${escapeHtml(r.title)}"
           data-artist="${escapeHtml(r.artist)}">
        <img class="mp-search-item-cover" src="${escapeHtml(r.picUrl)}" alt="" loading="lazy"
             onerror="this.style.display='none'" />
        <div class="mp-search-item-info">
          <span class="mp-search-item-title">${escapeHtml(r.title)}</span>
          <span class="mp-search-item-artist">${escapeHtml(r.artist)}</span>
        </div>
        <span class="mp-search-item-platform ${cls}">${badge}</span>
      </div>`;
      })
      .join("");

    container.querySelectorAll(".mp-search-item").forEach((el) => {
      el.addEventListener("click", () => {
        void this.playSearchResult(el as HTMLElement);
      });
    });
  }

  private async playSearchResult(el: HTMLElement): Promise<void> {
    const urlId = el.dataset.urlId!;
    const platform = el.dataset.platform!;
    const title = el.dataset.title!;
    const artist = el.dataset.artist!;

    try {
      const urlResponse = await musicApi.url(urlId, platform);
      if (!urlResponse.url) return;

      const track: Track = {
        id: `music_${platform}_${urlId}`,
        title,
        artist,
        duration: 0,
        source: "url",
        url: urlResponse.url,
      };

      this.engine.addTrack(track);
      await saveTrack(track);
      void this.syncAddToServer(track);
      this.renderPlaylist();

      (this.el("search-input") as HTMLInputElement).value = "";
      this.el("search-results").style.display = "none";
      this.el("playlist").style.display = "";

      const idx = this.engine.tracks.length - 1;
      await this.engine.loadTrack(idx);
      await this.engine.play();
    } catch (err) {
      console.error("Failed to play search result:", err);
    }
  }

  // ══════════════════════════════════════════
  //  UI Sync
  // ══════════════════════════════════════════

  private syncUI(): void {
    const track = this.engine.currentTrack;
    const isPlaying = this.engine.isPlaying;

    // Track info
    this.el("track-title").textContent = track?.title ?? "No Track Selected";
    this.el("track-artist").textContent = track?.artist ?? "Open your library to add music";

    // Favorite
    void this.syncFavoriteState();

    // Play/Pause icon
    this.el("icon-play").style.display = isPlaying ? "none" : "";
    this.el("icon-pause").style.display = isPlaying ? "" : "none";

    // Progress
    const dur = this.engine.duration;
    const cur = this.engine.currentTime;
    const pct = dur > 0 ? (cur / dur) * 100 : 0;
    this.el("progress-fill").style.width = `${pct}%`;
    this.el("progress-thumb").style.left = `${pct}%`;
    this.el("time-current").textContent = formatTime(cur);
    this.el("time-total").textContent = formatTime(dur);

    // Volume
    const volInput = this.el("volume-slider") as HTMLInputElement;
    volInput.value = String(Math.round(this.engine.volume * 100));

    const volIcon = this.el("volume-icon");
    const wave1 = this.el("vol-wave-1");
    const wave2 = this.el("vol-wave-2");
    if (this.engine.isMuted || this.engine.volume === 0) {
      volIcon.innerHTML =
        '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>';
    } else {
      wave1.style.display = this.engine.volume > 0.3 ? "" : "none";
      wave2.style.display = this.engine.volume > 0.6 ? "" : "none";
    }

    // Shuffle
    this.el("btn-shuffle").classList.toggle("active", this.engine.shuffle);

    // Repeat badge
    const badge = this.el("repeat-badge");
    const btnRepeat = this.el("btn-repeat");
    if (this.engine.repeat === "one") {
      badge.textContent = "1";
      btnRepeat.classList.add("active");
    } else if (this.engine.repeat === "all") {
      badge.textContent = "";
      btnRepeat.classList.add("active");
    } else {
      badge.textContent = "";
      btnRepeat.classList.remove("active");
    }

    // Vinyl & tonearm
    const viz = this.el("visualizer");
    viz.classList.toggle("playing", isPlaying);
    viz.classList.toggle("idle", !isPlaying);
    this.el("tonearm").classList.toggle("engaged", isPlaying);

    // Track count badge
    const countBadge = this.container.querySelector("#track-count");
    if (countBadge) {
      countBadge.textContent = String(this.engine.tracks.length);
    }

    // Lyrics highlight
    if (this.lyricsVisible) {
      this.updateLyricsHighlight();
    }

    // Playlist active item
    const items = this.container.querySelectorAll(".mp-playlist-item");
    items.forEach((el, i) => {
      el.classList.toggle("active", i === this.engine.currentIndex);
    });
  }

  private async syncFavoriteState(): Promise<void> {
    const track = this.engine.currentTrack;
    if (track) {
      this.currentFavorited = await isFavorite(track.id);
    } else {
      this.currentFavorited = false;
    }
    this.updateFavoriteIcon();
  }

  // ══════════════════════════════════════════
  //  Server Sync
  // ══════════════════════════════════════════

  private async syncAddToServer(track: Track): Promise<void> {
    if (!this.username) return;
    try {
      await tracksApi.create({
        id: track.id,
        title: track.title,
        artist: track.artist,
        duration: track.duration,
        source: track.source,
        url: track.url,
      });
      this.setSyncStatus(true);
    } catch {
      this.setSyncStatus(false);
    }
  }

  private async syncDeleteFromServer(id: string): Promise<void> {
    if (!this.username) return;
    try {
      await tracksApi.delete(id);
      this.setSyncStatus(true);
    } catch {
      this.setSyncStatus(false);
    }
  }

  mergeServerTracks(serverTracks: ServerTrack[]): void {
    const localTracks = this.engine.tracks;
    const serverIds = new Set(serverTracks.map((t) => t.id));
    const localOnly = localTracks.filter((t) => !serverIds.has(t.id));

    const merged: Track[] = [
      ...serverTracks.map((st) => {
        const local = localTracks.find((lt) => lt.id === st.id);
        return {
          id: st.id,
          title: st.title,
          artist: st.artist,
          duration: st.duration,
          source: st.source,
          url: st.url ?? undefined,
          dataUrl: local?.dataUrl,
        } satisfies Track;
      }),
      ...localOnly,
    ];

    this.engine.setTracks(merged);
    this.setSyncStatus(true);
    this.renderPlaylist();
  }

  private setSyncStatus(ok: boolean): void {
    const el = this.container.querySelector("#sync-status");
    if (el) {
      el.textContent = ok ? "✓" : "⚠";
      el.className = `mp-sync-status ${ok ? "synced" : "unsynced"}`;
      el.setAttribute("title", ok ? "Synced" : "Sync failed");
    }
  }

  private handleLogout(): void {
    setToken(null);
    this.engine.destroy();
    clearAllTracks().catch(console.error);
    window.location.reload();
  }

  private el(id: string): HTMLElement {
    return this.container.querySelector(`#${id}`)!;
  }
}

function escapeHtml(s: string): string {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}
