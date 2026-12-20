const express = require("express");
const videos = require("../data/videos");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();
const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

// Feed: newest first, a few at a time
router.get("/", async (req, res) => {
  const requested = Number.parseInt(req.query.limit, 10) || DEFAULT_LIMIT;
  const limit = Math.min(Math.max(requested, 1), MAX_LIMIT);

  const page = await videos.listVideos({ limit, cursor: req.query.cursor });
  if (!page) {
    return res.status(400).json({ error: "This page of the feed is out of date. Reload the feed." });
  }
  res.json(page);
});

// One video, with its rating
router.get("/:id", async (req, res) => {
  const video = await videos.getVideo(req.params.id);
  if (!video) return res.status(404).json({ error: "Video not found" });

  const rating = await videos.getRatingSummary(video.id);
  res.json({ ...video, rating });
});

// Creators only: start a new video
router.post("/", requireAuth, requireRole("creator"), async (req, res) => {
  const title = text(req.body?.title);
  const description = text(req.body?.description);

  if (!title || title.length > 100) {
    return res.status(400).json({ error: "Title is required and must be 100 characters or fewer" });
  }
  if (description.length > 1000) {
    return res.status(400).json({ error: "Description must be 1000 characters or fewer" });
  }

  const video = await videos.createVideo({
    title,
    description,
    creatorId: req.user.sub,
    creatorName: req.user.name,
  });
  res.status(201).json(video);
});

// Comments
router.get("/:id/comments", async (req, res) => {
  if (!(await videos.getVideo(req.params.id))) {
    return res.status(404).json({ error: "Video not found" });
  }
  res.json(await videos.listComments(req.params.id));
});

router.post("/:id/comments", requireAuth, async (req, res) => {
  if (!(await videos.getVideo(req.params.id))) {
    return res.status(404).json({ error: "Video not found" });
  }

  const body = text(req.body?.text);
  if (!body || body.length > 500) {
    return res.status(400).json({ error: "Comment must be between 1 and 500 characters" });
  }

  const comment = await videos.addComment({
    videoId: req.params.id,
    userId: req.user.sub,
    userName: req.user.name,
    text: body,
  });
  res.status(201).json(comment);
});

// Rating: one per user per video, rating again replaces it
router.put("/:id/rating", requireAuth, async (req, res) => {
  if (!(await videos.getVideo(req.params.id))) {
    return res.status(404).json({ error: "Video not found" });
  }

  const stars = req.body?.stars;
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    return res.status(400).json({ error: "Stars must be a whole number from 1 to 5" });
  }

  res.json(await videos.setRating({ videoId: req.params.id, userId: req.user.sub, stars }));
});

module.exports = router;