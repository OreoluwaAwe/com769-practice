const express = require("express");
const os = require("os");
const authRoutes = require("./routes/auth");
const videoRoutes = require("./routes/videos");

const app = express();
app.use(express.json({ limit: "100kb" }));

app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} pid=${process.pid} ${req.method} ${req.url}`);
  next();
});

app.get("/health", (req, res) => {
  res.json({ status: "ok", copy: os.hostname() });
});

app.use("/auth", authRoutes);
app.use("/videos", videoRoutes);

app.use((req, res) => res.status(404).json({ error: "Not found" }));

app.use((err, req, res, next) => {
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

module.exports = app;