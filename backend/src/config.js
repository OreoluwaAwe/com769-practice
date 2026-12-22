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
};