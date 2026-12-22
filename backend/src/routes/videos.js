const express = require("express");
const config = require("../config");
const videos = require("../data/videos");
const storage = require("../storage");
const ai = require("../ai");
const cache = require("../cache");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;
const VIDEO_TYPES = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

// Add short-lived links to the converted video and thumbnail.
// Older uploads made before the worker existed play from the original file.
async function withLinks(video) {
  const thumbnailUrl = video.thumbnailBlob ? await storage.getReadUrl("media", video.thumbnailBlob) : null;
  let playbackUrl = null;
  if (video.status === "ready" && video.playbackBlob) {
    playbackUrl = await storage.getReadUrl("media", video.playbackBlob);
  } else if (video.status === "ready" && video.blobName) {
    playbackUrl = await storage.getReadUrl("uploads", video.blobName);
  }
  return { ...video, thumbnailUrl, playbackUrl };
}

// Feed: ready videos, newest first, a few at a time, with thumbnails.
// Cached for a few seconds (cache-aside), because everyone sees the same feed.
router.get("/", async (req, res) => {
  const requested = Number.parseInt(req.query.limit, 10) || DEFAULT_LIMIT;
  const limit = Math.min(Math.max(requested, 1), MAX_LIMIT);
  const cursor = typeof req.query.cursor === "string" ? req.query.cursor : "";
  const ttlMs = config.feedCacheSeconds * 1000;

  const { value: page, hit } = await cache.getOrLoad(`feed:${limit}:${cursor}`, ttlMs, async () => {
    const result = await videos.listVideos({ limit, cursor: cursor || undefined });
    if (!result) return null;
    const items = await Promise.all(result.items.map(withLinks));
    return { items, nextCursor: result.nextCursor };
  });

  if (!page) {
    return res.status(400).json({ error: "This page of the feed is out of date. Reload the feed." });
  }
  res.set("X-Cache", ttlMs > 0 ? (hit ? "HIT" : "MISS") : "OFF");
  if (ttlMs > 0) res.set("Cache-Control", `public, max-age=${config.feedCacheSeconds}`);
  res.json(page);
});

// One video, with its rating, viewers' sentiment and links
router.get("/:id", async (req, res) => {
  const video = await videos.getVideo(req.params.id);
  if (!video) return res.status(404).json({ error: "Video not found" });

  const [rating, sentiment, linked] = await Promise.all([
    videos.getRatingSummary(video.id),
    videos.getSentimentSummary(video.id),
    withLinks(video),
  ]);
  res.json({ ...linked, rating, sentiment });
});

// Step 1 of posting: save the details and hand back a 15-minute upload link
router.post("/", requireAuth, async (req, res) => {
  const title = text(req.body?.title);
  const description = text(req.body?.description);
  const contentType = req.body?.contentType;
  const size = req.body?.size;

  if (!title || title.length > 100) {
    return res.status(400).json({ error: "Title is required and must be 100 characters or fewer" });
  }
  if (description.length > 1000) {
    return res.status(400).json({ error: "Description must be 1000 characters or fewer" });
  }
  if (!VIDEO_TYPES[contentType]) {
    return res.status(400).json({ error: "Choose an MP4, MOV or WebM video" });
  }
  if (!Number.isInteger(size) || size <= 0 || size > config.maxUploadBytes) {
    return res.status(400).json({ error: `Videos must be ${config.maxUploadMb} MB or smaller` });
  }

  const video = await videos.createVideo({
    title,
    description,
    creatorId: req.user.sub,
    creatorName: req.user.name,
    contentType,
    size,
    extension: VIDEO_TYPES[contentType],
  });
  const uploadUrl = await storage.getUploadUrl(video.blobName);
  res.status(201).json({ video, uploadUrl });
});

// Step 2 of posting: check the file, then hand it to the worker through the queue
router.post("/:id/complete", requireAuth, async (req, res) => {
  const video = await videos.getVideo(req.params.id);
  if (!video) return res.status(404).json({ error: "Video not found" });
  if (video.creatorId !== req.user.sub) {
    return res.status(403).json({ error: "You can only finish your own uploads" });
  }
  if (video.status !== "uploading") return res.json(video); // already finished: safe to call twice

  const blob = await storage.getBlobInfo(video.blobName);
  if (!blob) {
    return res.status(400).json({ error: "The video file hasn't arrived. Try uploading it again." });
  }
  if (blob.size > config.maxUploadBytes) {
    await storage.deleteBlob(video.blobName);
    await videos.updateVideo(video.id, { status: "failed" });
    return res.status(400).json({ error: `Videos must be ${config.maxUploadMb} MB or smaller` });
  }

  // Mark it processing BEFORE queueing, so a fast worker can't finish first and be overwritten
  const updated = await videos.updateVideo(video.id, {
    status: "processing",
    size: blob.size,
    uploadedAt: new Date().toISOString(),
  });
  try {
    await storage.enqueueConversion(video.id);
  } catch (err) {
    await videos.updateVideo(video.id, { status: "uploading" }); // let the user try again
    throw err;
  }
  res.json(updated);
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

  // Run both AI checks at the same time. Only the safety check can stop the comment.
  let safety, sentiment;
  try {
    [safety, sentiment] = await Promise.all([ai.checkSafety(body), ai.analyseSentiment(body)]);
  } catch (err) {
    console.error(`Content safety unavailable: ${err.message}`);
    return res.status(503).json({ error: "Comments are paused for a moment. Try again shortly." });
  }

  if (safety.blocked) {
    console.log(`BLOCKED comment on video ${req.params.id} by ${req.user.sub}: ${JSON.stringify(safety.categories)}`);
    return res.status(422).json({
      error: "This comment can't be posted because it may be harmful or offensive. Try rewording it.",
    });
  }

  const comment = await videos.addComment({
    videoId: req.params.id,
    userId: req.user.sub,
    userName: req.user.name,
    text: body,
    sentiment: sentiment?.label ?? null,
    sentimentScores: sentiment?.scores ?? null,
    safety: { checked: safety.checked, worst: safety.worst },
  });
  console.log(`Comment on video ${req.params.id}: sentiment=${comment.sentiment} safety=${safety.worst}`);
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