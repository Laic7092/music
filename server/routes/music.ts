import { Router, type Request, type Response } from "express";
import Meting from "@meting/core";
import { authMiddleware } from "../auth.js";

export const musicRouter = Router();
musicRouter.use(authMiddleware);

const ALL_PLATFORMS = ["netease", "tencent", "kugou", "kuwo", "baidu"] as const;
type MusicPlatform = (typeof ALL_PLATFORMS)[number];

interface SearchResultItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  picUrl: string;
  urlId: string;
  lyricId: string;
  platform: MusicPlatform;
}

interface MetingResult {
  id: string;
  name: string;
  artist: string | string[];
  album: string;
  pic_id: string;
  url_id: string;
  lyric_id: string;
  source: string;
}

function createMeting(platform: string): Meting {
  const api = new Meting(platform);
  api.format(true);
  return api;
}

async function enrichPic(api: Meting, item: MetingResult): Promise<SearchResultItem> {
  let picUrl = "";
  try {
    const picRaw = await api.pic(item.pic_id, 300);
    picUrl = JSON.parse(picRaw).url || "";
  } catch {
    // pic failure is non-fatal
  }
  return {
    id: item.id,
    title: item.name,
    artist: Array.isArray(item.artist) ? item.artist.join(", ") : String(item.artist ?? ""),
    album: item.album ?? "",
    duration: 0,
    picUrl,
    urlId: item.url_id,
    lyricId: item.lyric_id,
    platform: (item.source || "netease") as MusicPlatform,
  };
}

async function searchSingle(
  platform: MusicPlatform,
  q: string,
  page: number,
): Promise<SearchResultItem[]> {
  const api = createMeting(platform);
  const raw = await api.search(q, { page, limit: 20 });
  const items: MetingResult[] = JSON.parse(raw);
  return Promise.all(items.map((item) => enrichPic(api, item)));
}

// GET /api/music/search?q=keyword&platform=netease|tencent|kugou|kuwo|baidu|all&page=1
musicRouter.get("/search", async (req: Request, res: Response): Promise<void> => {
  try {
    const q = req.query.q as string | undefined;
    const platform = (req.query.platform as string) || "netease";
    const page = parseInt(req.query.page as string, 10) || 1;

    if (!q || !q.trim()) {
      res.status(400).json({ error: "Query parameter 'q' is required" });
      return;
    }

    const validPlatforms = [...ALL_PLATFORMS, "all"];
    if (!validPlatforms.includes(platform)) {
      res.status(400).json({ error: `Platform must be one of: ${validPlatforms.join(", ")}` });
      return;
    }

    if (platform === "all") {
      const settled = await Promise.allSettled(ALL_PLATFORMS.map((p) => searchSingle(p, q, page)));

      const results: SearchResultItem[] = [];
      settled.forEach((result, i) => {
        if (result.status === "fulfilled") {
          results.push(...result.value);
        } else {
          console.error(`${ALL_PLATFORMS[i]} search failed:`, result.reason);
        }
      });

      res.json({ results, total: results.length, page, platform: "all" });
    } else {
      const results = await searchSingle(platform as MusicPlatform, q, page);
      res.json({ results, total: results.length, page, platform });
    }
  } catch (err) {
    console.error("Search error:", err);
    res.status(502).json({ error: "Failed to search music platform" });
  }
});

// GET /api/music/url?id=song_id&platform=netease|tencent|kugou|kuwo|baidu
musicRouter.get("/url", async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.query.id as string | undefined;
    const platform = req.query.platform as string | undefined;

    if (!id || !platform) {
      res.status(400).json({ error: "Query parameters 'id' and 'platform' are required" });
      return;
    }

    if (!ALL_PLATFORMS.includes(platform as MusicPlatform)) {
      res.status(400).json({ error: `Platform must be one of: ${ALL_PLATFORMS.join(", ")}` });
      return;
    }

    const api = createMeting(platform);
    const raw = await api.url(id, 320);
    const result: { url: string; size: number; br: number } = JSON.parse(raw);

    if (!result.url) {
      res.status(404).json({ error: "Streaming URL not available for this song" });
      return;
    }

    res.json({ ...result, platform });
  } catch (err) {
    console.error("URL fetch error:", err);
    res.status(502).json({ error: "Failed to get streaming URL" });
  }
});

// GET /api/music/lyric?id=lyric_id&platform=netease|tencent|kugou|kuwo|baidu
musicRouter.get("/lyric", async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.query.id as string | undefined;
    const platform = req.query.platform as string | undefined;

    if (!id || !platform) {
      res.status(400).json({ error: "Query parameters 'id' and 'platform' are required" });
      return;
    }

    if (!ALL_PLATFORMS.includes(platform as MusicPlatform)) {
      res.status(400).json({ error: `Platform must be one of: ${ALL_PLATFORMS.join(", ")}` });
      return;
    }

    const api = createMeting(platform);
    const raw = await api.lyric(id);
    const result: { lyric: string; tlyric: string } = JSON.parse(raw);

    res.json(result);
  } catch (err) {
    console.error("Lyric fetch error:", err);
    res.status(502).json({ error: "Failed to get lyrics" });
  }
});
