const express = require("express");
const notifications = require("../data/notifications");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// Your latest notifications and how many are unread
router.get("/", requireAuth, async (req, res) => {
  res.json(await notifications.listForUser(req.user.sub));
});

// Mark everything as read (called when you open the notifications panel)
router.post("/read", requireAuth, async (req, res) => {
  const marked = await notifications.markAllRead(req.user.sub);
  res.json({ marked });
});

module.exports = router;
