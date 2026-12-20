const jwt = require("jsonwebtoken");
const config = require("../config");

function requireAuth(req, res, next) {
  const [scheme, token] = (req.get("authorization") || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Sign in to do this" });
  }
  try {
    req.user = jwt.verify(token, config.jwtSecret);
    next();
  } catch {
    res.status(401).json({ error: "Your session has expired. Sign in again." });
  }
}

function requireRole(role) {
  return (req, res, next) =>
    req.user?.role === role ? next() : res.status(403).json({ error: `Only ${role}s can do this` });
}

module.exports = { requireAuth, requireRole };