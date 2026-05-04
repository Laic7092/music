let authToken: string | null = localStorage.getItem("music_jwt");

export function setToken(token: string | null): void {
  authToken = token;
  if (token) {
    localStorage.setItem("music_jwt", token);
  } else {
    localStorage.removeItem("music_jwt");
  }
}

export function getToken(): string | null {
  return authToken;
}

export interface ServerTrack {
  id: string;
  title: string;
  artist: string;
  duration: number;
  source: "url" | "local";
  url: string | null;
  created_at?: string;
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };

  if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }

  const res = await fetch(path, { ...options, headers });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new ApiError(body.error || `Request failed (${res.status})`, res.status);
  }

  return res.json() as Promise<T>;
}

export interface AuthResponse {
  token: string;
  user: { id: number; username: string };
}

export const authApi = {
  register(username: string, password: string): Promise<AuthResponse> {
    return request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
  },

  login(username: string, password: string): Promise<AuthResponse> {
    return request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
  },

  me(): Promise<{ user: { id: number; username: string } }> {
    return request("/api/auth/me");
  },
};

export interface TrackPayload {
  id: string;
  title: string;
  artist: string;
  duration: number;
  source: "url" | "local";
  url?: string;
}

export const tracksApi = {
  list(): Promise<ServerTrack[]> {
    return request("/api/tracks");
  },

  create(track: TrackPayload): Promise<ServerTrack> {
    return request("/api/tracks", {
      method: "POST",
      body: JSON.stringify(track),
    });
  },

  delete(id: string): Promise<{ ok: boolean }> {
    return request(`/api/tracks/${id}`, { method: "DELETE" });
  },

  sync(tracks: TrackPayload[]): Promise<ServerTrack[]> {
    return request("/api/tracks/sync", {
      method: "POST",
      body: JSON.stringify(tracks),
    });
  },
};

// ── Music Search API ──

export interface MusicSearchResult {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  picUrl: string;
  urlId: string;
  lyricId: string;
  platform: "netease" | "tencent" | "kugou" | "kuwo" | "baidu";
}

export interface MusicSearchResponse {
  results: MusicSearchResult[];
  total: number;
  page: number;
  platform: string;
}

export interface MusicUrlResponse {
  url: string;
  size: number;
  br: number;
  platform: string;
}

export interface MusicLyricResponse {
  lyric: string;
  tlyric: string;
}

export const musicApi = {
  search(q: string, platform: string = "netease", page: number = 1): Promise<MusicSearchResponse> {
    const params = new URLSearchParams({ q, platform, page: String(page) });
    return request<MusicSearchResponse>(`/api/music/search?${params}`);
  },

  url(id: string, platform: string): Promise<MusicUrlResponse> {
    const params = new URLSearchParams({ id, platform });
    return request<MusicUrlResponse>(`/api/music/url?${params}`);
  },

  lyric(id: string, platform: string): Promise<MusicLyricResponse> {
    const params = new URLSearchParams({ id, platform });
    return request<MusicLyricResponse>(`/api/music/lyric?${params}`);
  },
};
