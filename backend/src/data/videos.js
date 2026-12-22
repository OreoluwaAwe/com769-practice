const { randomUUID } = require("crypto");
const db = require("../db");

// Remove Cosmos DB's internal fields before sending items to the browser
function clean(doc) {
  if (!doc) return null;
  const { _rid, _self, _etag, _attachments, _ts, ...rest } = doc;
  return rest;
}

async function readItem(container, id, partitionKey) {
  try {
    const { resource } = await container.item(id, partitionKey).read();
    return clean(resource);
  } catch (err) {
    if (err.code === 404) return null;
    throw err;
  }
}

// Feed: ready videos only, newest first. The cursor is the createdAt of the last video sent.
async function listVideos({ limit, cursor }) {
  if (cursor && Number.isNaN(Date.parse(cursor))) return null;

  const parameters = [{ name: "@take", value: limit + 1 }];
  let query = "SELECT TOP @take * FROM c WHERE c.status = 'ready' ORDER BY c.createdAt DESC";
  if (cursor) {
    query = "SELECT TOP @take * FROM c WHERE c.status = 'ready' AND c.createdAt < @cursor ORDER BY c.createdAt DESC";
    parameters.push({ name: "@cursor", value: cursor });
  }

  const { resources } = await db.videos.items.query({ query, parameters }).fetchAll();
  const items = resources.slice(0, limit).map(clean);
  const hasMore = resources.length > limit;
  return { items, nextCursor: hasMore ? items[items.length - 1].createdAt : null };
}

async function getVideo(id) {
  return readItem(db.videos, id, id);
}

async function createVideo({ title, description, creatorId, creatorName, contentType, size, extension }) {
  const id = randomUUID();
  const video = {
    id,
    title,
    description,
    creatorId,
    creatorName,
    status: "uploading",
    contentType,
    size,
    blobName: `${id}/original.${extension}`,
    views: 0,
    createdAt: new Date().toISOString(),
  };
  const { resource } = await db.videos.items.create(video);
  return clean(resource);
}

// Change only the fields given, using a Cosmos DB partial update (patch)
async function updateVideo(id, changes) {
  const operations = Object.entries(changes).map(([key, value]) => ({ op: "set", path: `/${key}`, value }));
  const { resource } = await db.videos.item(id, id).patch(operations);
  return clean(resource);
}

// Comments live in the video's partition, so this reads one partition only
async function listComments(videoId) {
  const { resources } = await db.comments.items
    .query(
      {
        query: "SELECT TOP 50 * FROM c WHERE c.videoId = @videoId ORDER BY c.createdAt DESC",
        parameters: [{ name: "@videoId", value: videoId }],
      },
      { partitionKey: videoId }
    )
    .fetchAll();
  return resources.map(clean);
}

async function addComment({ videoId, userId, userName, text, sentiment, sentimentScores, safety }) {
  const comment = {
    id: randomUUID(),
    videoId,
    userId,
    userName,
    text,
    sentiment, // positive | neutral | negative | mixed | null if the service was unavailable
    sentimentScores,
    safety, // { checked, worst } so you can audit what was let through
    createdAt: new Date().toISOString(),
  };
  const { resource } = await db.comments.items.create(comment);
  return clean(resource);
}

// How viewers feel about a video: counts of each sentiment, from one partition
async function getSentimentSummary(videoId) {
  const { resources } = await db.comments.items
    .query("SELECT c.sentiment AS label, COUNT(1) AS count FROM c GROUP BY c.sentiment", { partitionKey: videoId })
    .fetchAll();
  const summary = { positive: 0, neutral: 0, negative: 0, mixed: 0 };
  for (const row of resources) {
    if (row.label in summary) summary[row.label] = row.count;
  }
  return summary;
}

// id = userId inside the video's partition, so each user has exactly one rating per video
async function setRating({ videoId, userId, stars }) {
  await db.ratings.items.upsert({ id: userId, videoId, userId, stars, updatedAt: new Date().toISOString() });
  return getRatingSummary(videoId);
}

async function getRatingSummary(videoId) {
  const { resources } = await db.ratings.items
    .query("SELECT COUNT(1) AS count, SUM(c.stars) AS total FROM c", { partitionKey: videoId })
    .fetchAll();
  const count = resources[0]?.count ?? 0;
  const total = resources[0]?.total ?? 0;
  return { average: count ? Math.round((total / count) * 10) / 10 : null, count };
}

module.exports = {
  listVideos,
  getVideo,
  createVideo,
  updateVideo,
  listComments,
  addComment,
  getSentimentSummary,
  setRating,
  getRatingSummary,
};