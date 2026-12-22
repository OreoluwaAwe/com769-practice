function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

const maxUploadMb = Number(process.env.MAX_UPLOAD_MB) || 100;

module.exports = {
  port: Number(process.env.PORT) || 3000,
  jwtSecret: required("JWT_SECRET"),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "1h",
  cosmosConnectionString: required("COSMOS_CONNECTION_STRING"),
  cosmosDatabase: process.env.COSMOS_DATABASE || "videoapp",
  storageConnectionString: required("STORAGE_CONNECTION_STRING"),
  uploadsContainer: process.env.UPLOADS_CONTAINER || "uploads",
  mediaContainer: process.env.MEDIA_CONTAINER || "media",
  queueName: process.env.QUEUE_NAME || "video-jobs",
  maxUploadMb,
  maxUploadBytes: maxUploadMb * 1024 * 1024,

  // How long a page of the feed is cached, in seconds. 0 switches the cache off (used for the baseline test).
  feedCacheSeconds: Number(process.env.FEED_CACHE_SECONDS ?? 10),

  // Azure AI. If an endpoint is missing, that check is skipped and a warning is logged at startup.
  contentSafety: {
    endpoint: process.env.CONTENT_SAFETY_ENDPOINT || "",
    key: process.env.CONTENT_SAFETY_KEY || "",
    blockAtSeverity: Number(process.env.SAFETY_BLOCK_SEVERITY) || 4, // 0 safe, 2 low, 4 medium, 6 high
  },
  language: {
    endpoint: process.env.LANGUAGE_ENDPOINT || "",
    key: process.env.LANGUAGE_KEY || "",
  },
};