const express = require("express");
const config = require("../config");
const videos = require("../data/videos");
const notifications = require("../data/notifications");
const storage = require("../storage");
const ai = require("../ai");
const cache = require("../cache");
const { requireAuth, optionalAuth } = require("../middleware/auth");

const router = express.Router();
const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;
const VIDEO_TYPES = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };
const GENRES = [
  "Comedy", "Music", "Dance", "Sports", "Gaming", "Food", "Travel",
  "Education", "News", "Documentary", "Entertainment", "Other",
];
const AGE_RATINGS = ["U", "PG", "12", "15", "18"]; // UK-style film classifications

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

// Look a video up, or answer 404. Returns null when the response has already been sent.
async function findVideo(req, res) {
  const video = await videos.getVideo(req.params.id);
  if (!video) res.status(404).json({ error: "Video not found" });
  return video;
}

// Feed and search: ready videos, newest first, a few at a time, with thumbnails.
// Cached for a few seconds (cache-aside), because everyone sees the same results.
router.get("/", async (req, res) => {
  const requested = Number.parseInt(req.query.limit, 10) || DEFAULT_LIMIT;
  const limit = Math.min(Math.max(requested, 1), MAX_LIMIT);
  const cursor = typeof req.query.cursor === "string" ? req.query.cursor : "";
  const q = text(req.query.q).slice(0, 100);
  const genre = GENRES.includes(req.query.genre) ? req.query.genre : "";
  const ttlMs = config.feedCacheSeconds * 1000;

  const started = Date.now();
  const { value: page, hit } = await cache.getOrLoad(`feed:${limit}:${cursor}:${q.toLowerCase()}:${genre}`, ttlMs, async () => {
    const result = await videos.listVideos({ limit, cursor: cursor || undefined, q: q || undefined, genre: genre || undefined });
    if (!result) return null;
    const items = await Promise.all(result.items.map(withLinks));
    return { items, nextCursor: result.nextCursor };
  });

  if (!page) {
    return res.status(400).json({ error: "This page of the feed is out of date. Reload the feed." });
  }
  res.set("X-Cache", ttlMs > 0 ? (hit ? "HIT" : "MISS") : "OFF");
  if (ttlMs > 0) res.set("Cache-Control", `public, max-age=${config.feedCacheSeconds}`);
  res.json({ ...page, tookMs: Date.now() - started });
});

// The signed-in user's own videos, in every state, with totals for their dashboard
router.get("/mine", requireAuth, async (req, res) => {
  const mine = await videos.listByCreator(req.user.sub);
  const items = await Promise.all(
    mine.map(async (video) => ({ ...(await withLinks(video)), rating: await videos.getRatingSummary(video.id) }))
  );

  const rated = items.filter((v) => v.rating.count > 0);
  const totals = {
    videos: items.length,
    views: items.reduce((sum, v) => sum + (v.views ?? 0), 0),
    likes: items.reduce((sum, v) => sum + (v.likeCount ?? 0), 0),
    comments: items.reduce((sum, v) => sum + (v.commentCount ?? 0), 0),
    averageRating: rated.length
      ? Math.round((rated.reduce((sum, v) => sum + v.rating.average, 0) / rated.length) * 10) / 10
      : null,
  };
  res.json({ items, totals });
});

// Which of these videos has the signed-in user liked? Used by the feed, which is shared and cached.
router.get("/liked", requireAuth, async (req, res) => {
  const ids = text(req.query.ids).split(",").map((id) => id.trim()).filter(Boolean).slice(0, MAX_LIMIT);
  res.json({ liked: await videos.likedVideoIds(req.user.sub, ids) });
});

// One video, with its rating, viewers' sentiment and links.
// Signed-in users also get whether they liked it, their own rating, and whether it's theirs.
router.get("/:id", optionalAuth, async (req, res) => {
  const video = await findVideo(req, res);
  if (!video) return;

  const userId = req.user?.sub;
  const [rating, sentiment, linked, liked, myRating] = await Promise.all([
    videos.getRatingSummary(video.id),
    videos.getSentimentSummary(video.id),
    withLinks(video),
    userId ? videos.hasLiked(video.id, userId) : false,
    userId ? videos.getMyRating(video.id, userId) : null,
  ]);
  res.json({ ...linked, rating, sentiment, liked, myRating, isOwner: userId === video.creatorId });
});

// Step 1 of posting: save the details and hand back a 15-minute upload link
router.post("/", requireAuth, async (req, res) => {
  const title = text(req.body?.title);
  const description = text(req.body?.description);
  const publisher = text(req.body?.publisher);
  const producer = text(req.body?.producer);
  const genre = req.body?.genre;
  const ageRating = req.body?.ageRating;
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
  if (publisher.length > 100 || producer.length > 100) {
    return res.status(400).json({ error: "Publisher and producer must be 100 characters or fewer" });
  }
  if (!GENRES.includes(genre)) {
    return res.status(400).json({ error: "Choose a genre" });
  }
  if (!AGE_RATINGS.includes(ageRating)) {
    return res.status(400).json({ error: "Choose an age rating" });
  }

  const video = await videos.createVideo({
    title,
    description,
    publisher: publisher || req.user.name,
    producer: producer || req.user.name,
    genre,
    ageRating,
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
  const video = await findVideo(req, res);
  if (!video) return;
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

// Delete a video: only its owner can. Removes the files, comments, ratings and likes too.
router.delete("/:id", requireAuth, async (req, res) => {
  const video = await findVideo(req, res);
  if (!video) return;
  if (video.creatorId !== req.user.sub) {
    return res.status(403).json({ error: "You can only delete your own videos" });
  }

  await storage.deleteVideoFiles(video);
  await videos.deleteVideo(video.id);
  cache.clear(); // so this copy of the API stops showing it straight away
  console.log(`Deleted video ${video.id} by ${req.user.sub}`);
  res.status(204).end();
});

// Count a view. Anyone can watch, so this doesn't need signing in.
router.post("/:id/view", async (req, res) => {
  const views = await videos.incrementViews(req.params.id);
  if (views === null) return res.status(404).json({ error: "Video not found" });
  res.json({ views });
});

// Likes
router.put("/:id/like", requireAuth, async (req, res) => {
  const video = await findVideo(req, res);
  if (!video) return;

  const result = await videos.addLike({ videoId: video.id, userId: req.user.sub, userName: req.user.name });
  if (result.created && video.creatorId !== req.user.sub) {
    void notifications.notify({
      userId: video.creatorId,
      type: "like",
      actorName: req.user.name,
      videoId: video.id,
      videoTitle: video.title,
    });
  }
  res.json({ liked: result.liked, likeCount: result.likeCount });
});

router.delete("/:id/like", requireAuth, async (req, res) => {
  const video = await findVideo(req, res);
  if (!video) return;
  res.json(await videos.removeLike({ videoId: video.id, userId: req.user.sub }));
});

// Comments
router.get("/:id/comments", async (req, res) => {
  const video = await findVideo(req, res);
  if (!video) return;
  res.json(await videos.listComments(video.id));
});

router.post("/:id/comments", requireAuth, async (req, res) => {
  const video = await findVideo(req, res);
  if (!video) return;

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
    console.log(`BLOCKED comment on video ${video.id} by ${req.user.sub}: ${JSON.stringify(safety.categories)}`);
    return res.status(422).json({
      error: "This comment can't be posted because it may be harmful or offensive. Try rewording it.",
    });
  }

  const comment = await videos.addComment({
    videoId: video.id,
    userId: req.user.sub,
    userName: req.user.name,
    text: body,
    sentiment: sentiment?.label ?? null,
    sentimentScores: sentiment?.scores ?? null,
    safety: { checked: safety.checked, worst: safety.worst },
  });
  console.log(`Comment on video ${video.id}: sentiment=${comment.sentiment} safety=${safety.worst}`);

  if (video.creatorId !== req.user.sub) {
    void notifications.notify({
      userId: video.creatorId,
      type: "comment",
      actorName: req.user.name,
      videoId: video.id,
      videoTitle: video.title,
      text: body,
    });
  }
  res.status(201).json(comment);
});

// Rating: one per user per video, rating again replaces it. You can't rate your own video.
router.put("/:id/rating", requireAuth, async (req, res) => {
  const video = await findVideo(req, res);
  if (!video) return;
  if (video.creatorId === req.user.sub) {
    return res.status(403).json({ error: "You can't rate your own video" });
  }

  const stars = req.body?.stars;
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    return res.status(400).json({ error: "Stars must be a whole number from 1 to 5" });
  }

  const summary = await videos.setRating({ videoId: video.id, userId: req.user.sub, userName: req.user.name, stars });
  void notifications.notify({
    userId: video.creatorId,
    type: "rating",
    actorName: req.user.name,
    videoId: video.id,
    videoTitle: video.title,
    stars,
  });
  res.json({ ...summary, myRating: stars });
});

// Who rated this video: only its owner can see the list
router.get("/:id/ratings", requireAuth, async (req, res) => {
  const video = await findVideo(req, res);
  if (!video) return;
  if (video.creatorId !== req.user.sub) {
    return res.status(403).json({ error: "Only the person who posted this video can see who rated it" });
  }
  res.json(await videos.listRatings(video.id));
});

module.exports = router;
