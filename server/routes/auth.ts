import { Router, type Request } from "express";
import bcrypt from "bcryptjs";
import { getDB } from "../db.js";
import { signToken, authMiddleware, type JwtPayload } from "../auth.js";

export const authRouter = Router();

const SALT_ROUNDS = 10;

authRouter.post("/register", (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      res.status(400).json({ error: "Username and password are required" });
      return;
    }
    if (typeof username !== "string" || username.length < 2) {
      res.status(400).json({ error: "Username must be at least 2 characters" });
      return;
    }
    if (typeof password !== "string" || password.length < 4) {
      res.status(400).json({ error: "Password must be at least 4 characters" });
      return;
    }

    const db = getDB();
    const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
    if (existing) {
      res.status(409).json({ error: "Username already taken" });
      return;
    }

    const hash = bcrypt.hashSync(password, SALT_ROUNDS);
    const result = db
      .prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)")
      .run(username, hash);
    const userId = result.lastInsertRowid as number;

    const token = signToken({ userId, username });
    res.status(201).json({ token, user: { id: userId, username } });
  } catch (err) {
    console.error("Register error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

authRouter.post("/login", (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      res.status(400).json({ error: "Username and password are required" });
      return;
    }

    const db = getDB();
    const row = db
      .prepare("SELECT id, username, password_hash FROM users WHERE username = ?")
      .get(username) as { id: number; username: string; password_hash: string } | undefined;

    if (!row || !bcrypt.compareSync(password, row.password_hash)) {
      res.status(401).json({ error: "Invalid username or password" });
      return;
    }

    const token = signToken({ userId: row.id, username: row.username });
    res.json({ token, user: { id: row.id, username: row.username } });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

authRouter.get("/me", authMiddleware, (req, res) => {
  const user = (req as unknown as Request & { user: JwtPayload }).user;
  res.json({ user: { id: user.userId, username: user.username } });
});
