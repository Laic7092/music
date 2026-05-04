import { Router, type Request } from "express";
import { getDB } from "../db.js";
import { authMiddleware, type JwtPayload } from "../auth.js";

export const tracksRouter = Router();

tracksRouter.use(authMiddleware);

type AuthRequest = Request & { user: JwtPayload };

function getUser(req: AuthRequest) {
  return req.user;
}

tracksRouter.get("/", (req, res) => {
  try {
    const user = getUser(req as unknown as AuthRequest);
    const db = getDB();
    const tracks = db
      .prepare(
        "SELECT id, title, artist, duration, source, url, created_at FROM tracks WHERE user_id = ? ORDER BY created_at ASC",
      )
      .all(user.userId);
    res.json(tracks);
  } catch (err) {
    console.error("List tracks error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

tracksRouter.post("/", (req, res) => {
  try {
    const user = getUser(req as unknown as AuthRequest);
    const { id, title, artist, duration, source, url } = req.body;
    if (!id || !title || !source) {
      res.status(400).json({ error: "id, title, and source are required" });
      return;
    }

    const db = getDB();
    const stmt = db.prepare(`
      INSERT INTO tracks (id, user_id, title, artist, duration, source, url)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        artist = excluded.artist,
        duration = excluded.duration,
        source = excluded.source,
        url = excluded.url
    `);
    stmt.run(id, user.userId, title, artist ?? "", duration ?? 0, source, url ?? null);

    const saved = db
      .prepare(
        "SELECT id, title, artist, duration, source, url, created_at FROM tracks WHERE id = ?",
      )
      .get(id);
    res.status(201).json(saved);
  } catch (err) {
    console.error("Add track error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

tracksRouter.delete("/:id", (req, res) => {
  try {
    const user = getUser(req as unknown as AuthRequest);
    const db = getDB();
    const result = db
      .prepare("DELETE FROM tracks WHERE id = ? AND user_id = ?")
      .run(req.params.id, user.userId);
    if (result.changes === 0) {
      res.status(404).json({ error: "Track not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("Delete track error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

tracksRouter.post("/sync", (req, res) => {
  try {
    const user = getUser(req as unknown as AuthRequest);
    const incoming: Array<{
      id: string;
      title: string;
      artist?: string;
      duration?: number;
      source: string;
      url?: string;
    }> = req.body;

    if (!Array.isArray(incoming)) {
      res.status(400).json({ error: "Body must be an array of tracks" });
      return;
    }

    const db = getDB();
    const upsert = db.prepare(`
      INSERT INTO tracks (id, user_id, title, artist, duration, source, url)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        artist = excluded.artist,
        duration = excluded.duration,
        source = excluded.source,
        url = excluded.url
    `);

    const syncTx = db.transaction(() => {
      const incomingIds = incoming.map((t) => t.id);
      if (incomingIds.length > 0) {
        const placeholders = incomingIds.map(() => "?").join(",");
        db.prepare(`DELETE FROM tracks WHERE user_id = ? AND id NOT IN (${placeholders})`).run(
          user.userId,
          ...incomingIds,
        );
      } else {
        db.prepare("DELETE FROM tracks WHERE user_id = ?").run(user.userId);
      }

      for (const track of incoming) {
        upsert.run(
          track.id,
          user.userId,
          track.title,
          track.artist ?? "",
          track.duration ?? 0,
          track.source,
          track.url ?? null,
        );
      }
    });

    syncTx();

    const tracks = db
      .prepare(
        "SELECT id, title, artist, duration, source, url, created_at FROM tracks WHERE user_id = ? ORDER BY created_at ASC",
      )
      .all(user.userId);
    res.json(tracks);
  } catch (err) {
    console.error("Sync tracks error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});
