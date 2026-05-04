import type { RepeatMode, Track } from "./types";
import { loadAudioBlob } from "./storage";

type Listener = () => void;

export class AudioEngine {
  private audio: HTMLAudioElement;
  private _tracks: Track[] = [];
  private _currentIndex = -1;
  private _repeat: RepeatMode = "off";
  private _shuffle = false;
  private _shuffledOrder: number[] = [];
  private listeners = new Set<Listener>();
  private _isPlayRequested = false;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = "auto";
    this.audio.addEventListener("timeupdate", () => this.emit());
    this.audio.addEventListener("durationchange", () => this.emit());
    this.audio.addEventListener("ended", () => this.onEnded());
    this.audio.addEventListener("play", () => this.emit());
    this.audio.addEventListener("pause", () => this.emit());
    this.audio.addEventListener("error", () => this.emit());
  }

  onChange(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  get tracks(): Track[] {
    return this._tracks;
  }
  get currentIndex(): number {
    return this._currentIndex;
  }
  get currentTrack(): Track | null {
    return this._tracks[this._currentIndex] ?? null;
  }
  get isPlaying(): boolean {
    return !this.audio.paused;
  }
  get currentTime(): number {
    return this.audio.currentTime;
  }
  get duration(): number {
    return this.audio.duration || this.currentTrack?.duration || 0;
  }
  get volume(): number {
    return this.audio.volume;
  }
  get isMuted(): boolean {
    return this.audio.muted;
  }
  get repeat(): RepeatMode {
    return this._repeat;
  }
  get shuffle(): boolean {
    return this._shuffle;
  }

  setVolume(v: number): void {
    this.audio.volume = Math.max(0, Math.min(1, v));
    this.emit();
  }

  toggleMute(): void {
    this.audio.muted = !this.audio.muted;
    this.emit();
  }

  setRepeat(mode: RepeatMode): void {
    this._repeat = mode;
    this.emit();
  }

  toggleShuffle(): void {
    this._shuffle = !this._shuffle;
    if (this._shuffle) {
      this.buildShuffledOrder();
    }
    this.emit();
  }

  private buildShuffledOrder(): void {
    this._shuffledOrder = this._tracks.map((_, i) => i);
    // Fisher-Yates shuffle
    for (let i = this._shuffledOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this._shuffledOrder[i], this._shuffledOrder[j]] = [
        this._shuffledOrder[j],
        this._shuffledOrder[i],
      ];
    }
    // Move current to front
    if (this._currentIndex >= 0) {
      const idx = this._shuffledOrder.indexOf(this._currentIndex);
      if (idx > 0) {
        this._shuffledOrder.splice(idx, 1);
        this._shuffledOrder.unshift(this._currentIndex);
      }
    }
  }

  private getNextIndex(): number {
    if (this._tracks.length === 0) return -1;
    if (this._shuffle) {
      // Not yet shuffled or exhausted
      if (this._shuffledOrder.length === 0) this.buildShuffledOrder();
      return this._shuffledOrder[0] ?? -1;
    }
    return (this._currentIndex + 1) % this._tracks.length;
  }

  private getPrevIndex(): number {
    if (this._tracks.length === 0) return -1;
    if (this._shuffle) {
      // go to previously played
      return this._currentIndex;
    }
    return (this._currentIndex - 1 + this._tracks.length) % this._tracks.length;
  }

  async loadTrack(index: number): Promise<void> {
    if (index < 0 || index >= this._tracks.length) return;
    this._currentIndex = index;
    const track = this._tracks[index];
    this.audio.pause();

    if (track.source === "local") {
      const blob = await loadAudioBlob(track.id);
      if (blob) {
        if (track.dataUrl) URL.revokeObjectURL(track.dataUrl);
        track.dataUrl = URL.createObjectURL(blob);
        this.audio.src = track.dataUrl;
      }
    } else if (track.url) {
      this.audio.src = track.url;
    }

    this.audio.load();
    this.emit();
    if (this._isPlayRequested) {
      await this.play();
    }
  }

  async play(): Promise<void> {
    this._isPlayRequested = true;
    if (this._currentIndex < 0 && this._tracks.length > 0) {
      await this.loadTrack(0);
    }
    try {
      await this.audio.play();
    } catch {
      // Autoplay blocked, user needs to interact
    }
  }

  pause(): void {
    this._isPlayRequested = false;
    this.audio.pause();
  }

  async togglePlay(): Promise<void> {
    if (this.isPlaying) {
      this.pause();
    } else {
      await this.play();
    }
  }

  seek(time: number): void {
    this.audio.currentTime = Math.max(0, Math.min(time, this.duration || 0));
    this.emit();
  }

  async next(): Promise<void> {
    const nextIdx = this.getNextIndex();
    if (nextIdx >= 0) await this.loadTrack(nextIdx);
  }

  async prev(): Promise<void> {
    // If > 3s in, restart. Otherwise go to previous.
    if (this.audio.currentTime > 3) {
      this.seek(0);
    } else {
      const prevIdx = this.getPrevIndex();
      if (prevIdx >= 0) await this.loadTrack(prevIdx);
    }
  }

  private onEnded(): void {
    if (this._repeat === "one") {
      this.seek(0);
      void this.play();
    } else if (this._repeat === "all" || this._shuffle || this.getNextIndex() !== 0) {
      void this.next();
    } else {
      this._isPlayRequested = false;
      this.emit();
    }
  }

  setTracks(tracks: Track[]): void {
    this._tracks = tracks;
    if (this._shuffle) this.buildShuffledOrder();
    this.emit();
  }

  addTrack(track: Track): void {
    this._tracks.push(track);
    if (this._shuffle) this.buildShuffledOrder();
    this.emit();
  }

  async removeTrack(index: number): Promise<void> {
    if (index < 0 || index >= this._tracks.length) return;
    this._tracks.splice(index, 1);
    if (this._shuffle) this.buildShuffledOrder();
    if (index === this._currentIndex) {
      this.audio.pause();
      this.audio.src = "";
      if (this._tracks.length === 0) {
        this._currentIndex = -1;
      } else {
        const next = Math.min(index, this._tracks.length - 1);
        await this.loadTrack(next);
      }
    } else if (index < this._currentIndex) {
      this._currentIndex--;
    }
    this.emit();
  }

  destroy(): void {
    this.audio.pause();
    this.audio.src = "";
    this.listeners.clear();
  }
}
