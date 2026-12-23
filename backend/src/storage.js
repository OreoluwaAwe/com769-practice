const { BlobServiceClient, BlobSASPermissions, SASProtocol } = require("@azure/storage-blob");
const { QueueClient } = require("@azure/storage-queue");
const config = require("./config");

const service = BlobServiceClient.fromConnectionString(config.storageConnectionString);
const containers = {
  uploads: service.getContainerClient(config.uploadsContainer), // originals, as uploaded
  media: service.getContainerClient(config.mediaContainer), // converted videos and thumbnails
};
const jobs = new QueueClient(config.storageConnectionString, config.queueName);

// A SAS URL gives access to ONE file, for ONE purpose, for a limited time (Valet Key pattern)
async function sasUrl(container, blobName, permissions, minutes) {
  const blob = containers[container].getBlockBlobClient(blobName);
  return blob.generateSasUrl({
    permissions: BlobSASPermissions.parse(permissions),
    startsOn: new Date(Date.now() - 5 * 60 * 1000), // allow for clock differences
    expiresOn: new Date(Date.now() + minutes * 60 * 1000),
    protocol: SASProtocol.Https,
  });
}

// "cw" = create and write only: the holder can upload this file but not read or list anything
function getUploadUrl(blobName) {
  return sasUrl("uploads", blobName, "cw", 15);
}

// "r" = read only, for playing videos and showing thumbnails
function getReadUrl(container, blobName) {
  return sasUrl(container, blobName, "r", 60);
}

async function getBlobInfo(blobName) {
  try {
    const props = await containers.uploads.getBlockBlobClient(blobName).getProperties();
    return { size: props.contentLength, contentType: props.contentType };
  } catch (err) {
    if (err.statusCode === 404) return null;
    throw err;
  }
}

async function deleteBlob(blobName) {
  await containers.uploads.getBlockBlobClient(blobName).deleteIfExists();
}

// Remove every file belonging to a video: the original, the converted video and the thumbnail
async function deleteVideoFiles(video) {
  const deletions = [];
  if (video.blobName) deletions.push(containers.uploads.getBlockBlobClient(video.blobName).deleteIfExists());
  if (video.playbackBlob) deletions.push(containers.media.getBlockBlobClient(video.playbackBlob).deleteIfExists());
  if (video.thumbnailBlob) deletions.push(containers.media.getBlockBlobClient(video.thumbnailBlob).deleteIfExists());
  await Promise.all(deletions);
}

// Put a conversion job on the queue. The worker only needs the video's ID.
async function enqueueConversion(videoId) {
  await jobs.sendMessage(JSON.stringify({ videoId, queuedAt: new Date().toISOString() }));
}

module.exports = { getUploadUrl, getReadUrl, getBlobInfo, deleteBlob, deleteVideoFiles, enqueueConversion };
