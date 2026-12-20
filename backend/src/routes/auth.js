const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const config = require("../config");
const users = require("../data/users");

const router = express.Router();
const ROLES = ["creator", "consumer"];

router.post("/register", async (req, res) => {
  const { email, password, displayName, role } = req.body ?? {};

  if (!email || !password || !displayName) {
    return res.status(400).json({ error: "Email, password and display name are required" });
  }
  if (!ROLES.includes(role)) {
    return res.status(400).json({ error: "Role must be creator or consumer" });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters" });
  }
  if (await users.findUserByEmail(email)) {
    return res.status(409).json({ error: "An account with this email already exists" });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await users.createUser({ email: email.toLowerCase(), passwordHash, role, displayName });
  res.status(201).json({ id: user.id, email: user.email, role: user.role, displayName: user.displayName });
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  const user = email ? await users.findUserByEmail(email) : null;

  if (!user || !password || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: "Email or password is incorrect" });
  }

  const token = jwt.sign({ sub: user.id, role: user.role, name: user.displayName }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
  res.json({ token, user: { id: user.id, role: user.role, displayName: user.displayName } });
});

module.exports = router;