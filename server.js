const express = require("express");
const session = require("express-session");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "change-this-password";
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "participants.json");
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");

// Railway / Proxy uchun muhim sozlama
app.set("trust proxy", 1);

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) {
  fs.writeFileSync(DATA_FILE, JSON.stringify({ participants: [], winners: [], drawLog: [], registrationOpen: true }, null, 2));
}

function readData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); }
  catch { return { participants: [], winners: [], drawLog: [], registrationOpen: true }; }
}
function saveData(data) {
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}
function normalizeUsername(v) {
  return String(v || "").trim().replace(/^@/, "").toLowerCase();
}
function publicData(data) {
  return {
    participantsCount: data.participants.length,
    registrationOpen: data.registrationOpen,
    winners: data.winners.map(w => ({ username: w.username, winnerNumber: w.winnerNumber, drawnAt: w.drawnAt })),
    remaining: data.participants.filter(p => !data.winners.some(w => w.username.toLowerCase() === p.username.toLowerCase())).length,
    finished: data.winners.length >= 3
  };
}

app.use(express.json({ limit: "30kb" }));
app.use(session({
  name: "giveaway-admin",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { 
    httpOnly: true, 
    sameSite: "lax", 
    secure: process.env.NODE_ENV === "production", 
    maxAge: 4 * 60 * 60 * 1000 
  }
}));

// public yoki Public papkalarini qo'llab-quvvatlash
const publicPath = fs.existsSync(path.join(__dirname, "Public")) ? path.join(__dirname, "Public") : path.join(__dirname, "public");
app.use(express.static(publicPath));

app.use((req, res, next) => { 
  res.set("X-Content-Type-Options", "nosniff"); 
  res.set("X-Frame-Options", "DENY"); 
  res.set("Referrer-Policy", "same-origin"); 
  next(); 
});

function admin(req, res, next) { 
  if (req.session && req.session.isAdmin) return next(); 
  return res.status(401).json({ error: "Admin login required" }); 
}

app.get("/api/status", (req, res) => res.json(publicData(readData())));
app.post("/api/register", (req, res) => {
  const data = readData();
  if (!data.registrationOpen || data.winners.length >= 3) return res.status(403).json({ error: "Ro'yxatdan o'tish yopilgan." });
  const username = String(req.body.username || "").trim().replace(/^@/, "");
  const phone = String(req.body.phone || "").trim();
  const clean = normalizeUsername(username);
  if (!/^[a-zA-Z0-9_]{5,32}$/.test(username)) return res.status(400).json({ error: "Username 5–32 belgidan iborat bo‘lsin (harf, raqam, _)." });
  if (!/^\+?[0-9 ()-]{7,20}$/.test(phone)) return res.status(400).json({ error: "Telefon raqamini to‘g‘ri kiriting." });
  if (data.participants.some(p => normalizeUsername(p.username) === clean)) return res.status(409).json({ error: "Bu username avval ro‘yxatdan o‘tgan." });
  const participant = { id: crypto.randomUUID(), username, phone, registeredAt: new Date().toISOString() };
  data.participants.push(participant); 
  saveData(data);
  res.json({ success: true, message: "Ro‘yxatdan muvaffaqiyatli o‘tdingiz!", id: participant.id, ...publicData(data) });
});

app.get("/api/check", (req, res) => {
  const username = normalizeUsername(req.query.username);
  const data = readData();
  const p = data.participants.find(x => normalizeUsername(x.username) === username);
  if (!p) return res.json({ found: false });
  const winner = data.winners.find(w => normalizeUsername(w.username) === username);
  res.json({ found: true, username: p.username, winner: !!winner, winnerNumber: winner ? winner.winnerNumber : null });
});

app.post("/api/admin/login", (req, res) => {
  const password = String(req.body.password || "");
  if (!password || password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Parol noto‘g‘ri." });
  }
  req.session.isAdmin = true; 
  res.json({ success: true });
});

app.post("/api/admin/logout", admin, (req, res) => req.session.destroy(() => res.json({ success: true })));
app.get("/api/admin/me", (req, res) => res.json({ loggedIn: !!(req.session && req.session.isAdmin) }));

app.get("/api/admin/data", admin, (req, res) => {
  const data = readData();
  res.json({ ...publicData(data), participants: data.participants, drawLog: data.drawLog, winners: data.winners });
});

app.post("/api/admin/registration", admin, (req, res) => {
  const data = readData(); 
  data.registrationOpen = !!req.body.open; 
  saveData(data); 
  res.json(publicData(data));
});

app.post("/api/admin/draw", admin, (req, res) => {
  const data = readData();
  if (data.winners.length >= 3) return res.status(409).json({ error: "3 ta g‘olib allaqachon aniqlangan." });
  if (!data.participants.length) return res.status(400).json({ error: "Ishtirokchilar yo‘q." });
  const won = new Set(data.winners.map(w => normalizeUsername(w.username)));
  const eligible = data.participants.filter(p => !won.has(normalizeUsername(p.username)));
  if (!eligible.length) return res.status(400).json({ error: "Yutmagan ishtirokchi qolmadi." });
  const idx = crypto.randomInt(eligible.length);
  const p = eligible[idx];
  const winner = { username: p.username, winnerNumber: data.winners.length + 1, drawnAt: new Date().toISOString(), participantId: p.id };
  data.winners.push(winner);
  data.drawLog.push({ ...winner, eligibleCount: eligible.length });
  saveData(data);
  res.json({ winner, ...publicData(data) });
});

app.get("/api/admin/export", admin, (req, res) => {
  const data = readData();
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=participants.csv");
  const rows = [["ID","Username","Phone","Registered","Winner"]];
  data.participants.forEach(p => rows.push([p.id, p.username, p.phone, p.registeredAt, data.winners.some(w => w.participantId === p.id) ? "YES" : "NO"]));
  res.send("\uFEFF" + rows.map(r => r.map(v => '"' + String(v ?? "").replace(/"/g,'""') + '"').join(",")).join("\n"));
});

app.get("/api/admin/winner-link/:username", admin, (req, res) => res.json({ url: "https://t.me/" + encodeURIComponent(req.params.username.replace(/^@/, "")) }));

app.listen(PORT, '0.0.0.0', () => console.log(`Giveaway server listening on ${PORT}`));
