const jwt = require("jsonwebtoken");
const config = require("../config");

function readToken(req) {
  const [scheme, token] = (req.get("authorization") || "").split(" ");
  return scheme === "Bearer" && token ? token : null;
}

function requireAuth(req, res, next) {
  const token = readToken(req);
  if (!token) {
    return res.status(401).json({ error: "Sign in to do this" });
  }
  try {
    req.user = jwt.verify(token, config.jwtSecret);
    next();
  } catch {
    res.status(401).json({ error: "Your session has expired. Sign in again." });
  }
}

// For pages anyone can see, but which show extra details to signed-in users
// (for example whether you liked the video). A missing or expired token is simply ignored.
function optionalAuth(req, res, next) {
  const token = readToken(req);
  if (token) {
    try {
      req.user = jwt.verify(token, config.jwtSecret);
    } catch {
      req.user = undefined;
    }
  }
  next();
}

function requireRole(role) {
  return (req, res, next) =>
    req.user?.role === role ? next() : res.status(403).json({ error: `Only ${role}s can do this` });
}

module.exports = { requireAuth, optionalAuth, requireRole };
