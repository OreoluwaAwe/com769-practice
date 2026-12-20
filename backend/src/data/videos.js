const { randomUUID } = require("crypto");

// Placeholder stores. Lost on restart, and not shared between copies.
// Replaced by the database in round 4.
const videos = [];
const comments = [];
const ratings = new Map(); // key "videoId:userId" -> stars (1-5)

// Three sample videos so the feed isn't empty
const sampleTitles = ["Morning in Birmingham", "Five-minute pasta", "Street football skills"];
sampleTitles.forEach((title, i) => {
  videos.push({
    id: randomUUID(),
    title,
    description: "Sample video",
    creatorId: "sample",
    creatorName: "Sample Creator",
    status: "ready",
    views: 0,
    createdAt: new Date(Date.now() - (i + 1) * 60_000).toISOString(),
  });
});

function newestFirst(a, b) {
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

async function listVideos({ limit, cursor }) {
  const sorted = [...videos].sort(newestFirst);

  let start = 0;
  if (cursor) {
    const index = sorted.findIndex((v) => v.id === cursor);
    if (index === -1) return null; // cursor no longer valid
    start = index + 1;
  }

  const items = sorted.slice(start, start + limit);
  const hasMore = start + limit < sorted.length;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}

async function getVideo(id) {
  return videos.find((v) => v.id === id) || null;
}

async function createVideo({ title, description, creatorId, creatorName }) {
  const video = {
    id: randomUUID(),
    title,
    description,
    creatorId,
    creatorName,
    status: "uploading",
    views: 0,
    createdAt: new Date().toISOString(),
  };
  videos.push(video);
  return video;
}

async function listComments(videoId) {
  return comments.filter((c) => c.videoId === videoId).sort(newestFirst);
}

async function addComment({ videoId, userId, userName, text }) {
  const comment = { id: randomUUID(), videoId, userId, userName, text, createdAt: new Date().toISOString() };
  comments.push(comment);
  return comment;
}

async function setRating({ videoId, userId, stars }) {
  ratings.set(`${videoId}:${userId}`, stars);
  return getRatingSummary(videoId);
}

async function getRatingSummary(videoId) {
  const stars = [...ratings].filter(([key]) => key.startsWith(`${videoId}:`)).map(([, value]) => value);
  const average = stars.length ? Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10 : null;
  return { average, count: stars.length };
}

module.exports = { listVideos, getVideo, createVideo, listComments, addComment, setRating, getRatingSummary };