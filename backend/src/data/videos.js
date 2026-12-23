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

// Add (or take away) a number from a counter on the video, e.g. likeCount.
// "incr" is done inside Cosmos DB, so two people liking at once can't overwrite each other.
async function bump(videoId, field, by) {
  const { resource } = await db.videos.item(videoId, videoId).patch([{ op: "incr", path: `/${field}`, value: by }]);
  return resource?.[field] ?? 0;
}

// Feed and search: ready videos only, newest first. The cursor is the createdAt of the last video sent.
// q searches titles (ignoring upper/lower case); genre must match exactly.
async function listVideos({ limit, cursor, q, genre }) {
  if (cursor && Number.isNaN(Date.parse(cursor))) return null;

  const conditions = ["c.status = 'ready'"];
  const parameters = [{ name: "@take", value: limit + 1 }];
  if (cursor) {
    conditions.push("c.createdAt < @cursor");
    parameters.push({ name: "@cursor", value: cursor });
  }
  if (q) {
    conditions.push("CONTAINS(c.title, @q, true)");
    parameters.push({ name: "@q", value: q });
  }
  if (genre) {
    conditions.push("c.genre = @genre");
    parameters.push({ name: "@genre", value: genre });
  }

  const query = `SELECT TOP @take * FROM c WHERE ${conditions.join(" AND ")} ORDER BY c.createdAt DESC`;
  const { resources } = await db.videos.items.query({ query, parameters }).fetchAll();
  const items = resources.slice(0, limit).map(clean);
  const hasMore = resources.length > limit;
  return { items, nextCursor: hasMore ? items[items.length - 1].createdAt : null };
}

// Everything one person has posted, in any state (uploading, processing, ready, failed)
async function listByCreator(creatorId) {
  const { resources } = await db.videos.items
    .query({
      query: "SELECT TOP 50 * FROM c WHERE c.creatorId = @creatorId ORDER BY c.createdAt DESC",
      parameters: [{ name: "@creatorId", value: creatorId }],
    })
    .fetchAll();
  return resources.map(clean);
}

async function getVideo(id) {
  return readItem(db.videos, id, id);
}

async function createVideo({
  title,
  description,
  publisher,
  producer,
  genre,
  ageRating,
  creatorId,
  creatorName,
  contentType,
  size,
  extension,
}) {
  const id = randomUUID();
  const video = {
    id,
    title,
    description,
    publisher,
    producer,
    genre,
    ageRating,
    creatorId,
    creatorName,
    status: "uploading",
    contentType,
    size,
    blobName: `${id}/original.${extension}`,
    views: 0,
    likeCount: 0,
    commentCount: 0,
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

// Returns the new view count, or null if the video doesn't exist
async function incrementViews(id) {
  try {
    return await bump(id, "views", 1);
  } catch (err) {
    if (err.code === 404) return null;
    throw err;
  }
}

// Delete every item for one video from a container partitioned by /videoId
async function deletePartition(container, videoId) {
  const { resources } = await container.items
    .query("SELECT c.id FROM c", { partitionKey: videoId })
    .fetchAll();
  for (const { id } of resources) {
    await container.item(id, videoId).delete();
  }
}

// Remove a video and everything attached to it (comments, ratings, likes)
async function deleteVideo(id) {
  await Promise.all([
    deletePartition(db.comments, id),
    deletePartition(db.ratings, id),
    deletePartition(db.likes, id),
  ]);
  try {
    await db.videos.item(id, id).delete();
  } catch (err) {
    if (err.code !== 404) throw err;
  }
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
  await bump(videoId, "commentCount", 1).catch(() => {}); // the counter is nice to have, not essential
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
async function setRating({ videoId, userId, userName, stars }) {
  await db.ratings.items.upsert({ id: userId, videoId, userId, userName, stars, updatedAt: new Date().toISOString() });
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

// The signed-in user's own rating for a video (a cheap point read), or null
async function getMyRating(videoId, userId) {
  const rating = await readItem(db.ratings, userId, videoId);
  return rating ? rating.stars : null;
}

// Who rated a video, newest first. Only the video's owner is shown this.
async function listRatings(videoId) {
  const { resources } = await db.ratings.items
    .query("SELECT c.userName, c.stars, c.updatedAt FROM c ORDER BY c.updatedAt DESC", { partitionKey: videoId })
    .fetchAll();
  return resources.map((r) => ({ userName: r.userName || "A viewer", stars: r.stars, updatedAt: r.updatedAt }));
}

// Likes: one item per user per video (id = userId), so liking twice can't count twice
async function addLike({ videoId, userId, userName }) {
  try {
    await db.likes.items.create({ id: userId, videoId, userId, userName, createdAt: new Date().toISOString() });
  } catch (err) {
    if (err.code === 409) {
      const video = await getVideo(videoId);
      return { liked: true, likeCount: video?.likeCount ?? 0, created: false };
    }
    throw err;
  }
  return { liked: true, likeCount: await bump(videoId, "likeCount", 1), created: true };
}

async function removeLike({ videoId, userId }) {
  try {
    await db.likes.item(userId, videoId).delete();
  } catch (err) {
    if (err.code === 404) {
      const video = await getVideo(videoId);
      return { liked: false, likeCount: video?.likeCount ?? 0 };
    }
    throw err;
  }
  return { liked: false, likeCount: Math.max(0, await bump(videoId, "likeCount", -1)) };
}

async function hasLiked(videoId, userId) {
  return Boolean(await readItem(db.likes, userId, videoId));
}

// Which of these videos has the user liked? One point read per video, all at once.
async function likedVideoIds(userId, videoIds) {
  const results = await Promise.all(videoIds.map(async (id) => ((await hasLiked(id, userId)) ? id : null)));
  return results.filter(Boolean);
}

module.exports = {
  listVideos,
  listByCreator,
  getVideo,
  createVideo,
  updateVideo,
  incrementViews,
  deleteVideo,
  listComments,
  addComment,
  getSentimentSummary,
  setRating,
  getRatingSummary,
  getMyRating,
  listRatings,
  addLike,
  removeLike,
  hasLiked,
  likedVideoIds,
};
