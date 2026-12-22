// Fake settings so the app loads in tests without any real Azure resources.
// Every database, storage and AI call is replaced with a mock in the tests themselves.
process.env.JWT_SECRET ??= "test-secret";
process.env.COSMOS_CONNECTION_STRING ??= "AccountEndpoint=https://localhost:8081/;AccountKey=dGVzdA==;";
process.env.STORAGE_CONNECTION_STRING ??=
  "DefaultEndpointsProtocol=https;AccountName=test;AccountKey=dGVzdA==;EndpointSuffix=core.windows.net";
process.env.CONTENT_SAFETY_ENDPOINT ??= "https://safety.invalid/";
process.env.LANGUAGE_ENDPOINT ??= "https://language.invalid/";

const jwt = require("jsonwebtoken");
const app = require("../src/app");

function tokenFor(user = { sub: "user-1", role: "user", name: "Test User" }) {
  return jwt.sign(user, process.env.JWT_SECRET, { expiresIn: "5m" });
}

module.exports = { app, tokenFor };