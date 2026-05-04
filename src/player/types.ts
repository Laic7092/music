export interface Track {
  id: string;
  title: string;
  artist: string;
  duration: number;
  source: "url" | "local";
  url?: string;
  /** Base64 data URL or blob URL for offline playback */
  dataUrl?: string;
}

export type RepeatMode = "off" | "one" | "all";

export interface PlayerState {
  tracks: Track[];
  currentIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  repeat: RepeatMode;
  shuffle: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
  createdAt: number;
}

export interface LyricLine {
  time: number;
  text: string;
}
