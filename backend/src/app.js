const express = require("express");
const os = require("os");
const authRoutes = require("./routes/auth");
const videoRoutes = require("./routes/videos");
const notificationRoutes = require("./routes/notifications");

const app = express();
app.disable("x-powered-by"); // don't advertise that the server runs Express
app.use(express.json({ limit: "100kb" }));

// Label every response with the copy that answered, and log each request
app.use((req, res, next) => {
  res.set("X-Served-By", os.hostname());
  console.log(`${new Date().toISOString()} pid=${process.pid} ${req.method} ${req.url}`);
  next();
});

app.get("/health", (req, res) => {
  res.json({ status: "ok", copy: os.hostname() });
});

app.use("/auth", authRoutes);
app.use("/videos", videoRoutes);
app.use("/notifications", notificationRoutes);

app.use((req, res) => res.status(404).json({ error: "Not found" }));

// Errors raised on purpose (like 409) keep their message; anything else is a plain 500
app.use((err, req, res, next) => {
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

module.exports = app;
