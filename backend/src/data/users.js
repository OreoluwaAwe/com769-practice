const { randomUUID } = require("crypto");

// Placeholder store. Lost on restart, and not shared between copies.
// Replaced by the database in round 4.
const users = [];

async function createUser({ email, passwordHash, role, displayName }) {
  const user = { id: randomUUID(), email, passwordHash, role, displayName, createdAt: new Date().toISOString() };
  users.push(user);
  return user;
}

async function findUserByEmail(email) {
  return users.find((u) => u.email === email.toLowerCase()) || null;
}

module.exports = { createUser, findUserByEmail };