const { randomUUID } = require("crypto");
const db = require("../db");

// Notifications are partitioned by the user they're for, so reading your own is one partition.
// Types: like, comment, rating, ready, failed

// Saving a notification must never break the action that caused it (a like, a comment...),
// so any failure is logged and ignored.
async function notify({ userId, type, actorName, videoId, videoTitle, stars, text }) {
  if (!userId || userId === "sample") return;
  try {
    await db.notifications.items.create({
      id: randomUUID(),
      userId,
      type,
      actorName: actorName ?? null,
      videoId,
      videoTitle,
      stars: stars ?? null,
      text: text ? text.slice(0, 120) : null,
      read: false,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn(`Notification not saved (${type} for ${userId}): ${err.message}`);
  }
}

async function listForUser(userId) {
  const { resources } = await db.notifications.items
    .query(
      {
        query: "SELECT TOP 30 * FROM c WHERE c.userId = @userId ORDER BY c.createdAt DESC",
        parameters: [{ name: "@userId", value: userId }],
      },
      { partitionKey: userId }
    )
    .fetchAll();
  const items = resources.map(({ _rid, _self, _etag, _attachments, _ts, ...rest }) => rest);
  return { items, unread: items.filter((n) => !n.read).length };
}

async function markAllRead(userId) {
  const { resources } = await db.notifications.items
    .query("SELECT c.id FROM c WHERE c.read = false", { partitionKey: userId })
    .fetchAll();
  await Promise.all(
    resources.map(({ id }) => db.notifications.item(id, userId).patch([{ op: "set", path: "/read", value: true }]))
  );
  return resources.length;
}

module.exports = { notify, listForUser, markAllRead };
