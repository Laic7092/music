import express from "express";
import { initDB } from "./db.js";
import { authRouter } from "./routes/auth.js";
import { tracksRouter } from "./routes/tracks.js";
import { musicRouter } from "./routes/music.js";

const app = express();
const PORT = parseInt(process.env.PORT || "3001", 10);

app.use(express.json({ limit: "1mb" }));

initDB();

app.use("/api/auth", authRouter);
app.use("/api/music", musicRouter);
app.use("/api/tracks", tracksRouter);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
