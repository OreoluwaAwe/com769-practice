const { randomUUID } = require("crypto");
const { users } = require("../db");

// Stored as { id: email, userId, ... } so login is a cheap point read by email.
// The rest of the app still sees user.id as the user's ID.
function toUser(doc) {
  if (!doc) return null;
  return {
    id: doc.userId,
    email: doc.id,
    passwordHash: doc.passwordHash,
    role: doc.role,
    displayName: doc.displayName,
    createdAt: doc.createdAt,
  };
}

async function createUser({ email, passwordHash, role, displayName }) {
  const doc = {
    id: email.toLowerCase(),
    userId: randomUUID(),
    passwordHash,
    role,
    displayName,
    createdAt: new Date().toISOString(),
  };
  try {
    const { resource } = await users.items.create(doc);
    return toUser(resource);
  } catch (err) {
    if (err.code === 409) {
      const conflict = new Error("An account with this email already exists");
      conflict.status = 409;
      throw conflict;
    }
    throw err;
  }
}

async function findUserByEmail(email) {
  const id = email.toLowerCase();
  try {
    const { resource } = await users.item(id, id).read();
    return toUser(resource);
  } catch (err) {
    if (err.code === 404) return null;
    throw err;
  }
}

module.exports = { createUser, findUserByEmail };