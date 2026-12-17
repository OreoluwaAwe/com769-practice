const express = require("express");
const os = require("os");

const app = express();
const port = process.env.PORT || 3000;

app.get("/health", (req, res) => {
  res.json({ status: "ok", copy: os.hostname() });
});

app.listen(port, () => console.log(`API running on port ${port}`));