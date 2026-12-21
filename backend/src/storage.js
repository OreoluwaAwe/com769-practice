const { BlobServiceClient, BlobSASPermissions, SASProtocol } = require("@azure/storage-blob");
const config = require("./config");

const service = BlobServiceClient.fromConnectionString(config.storageConnectionString);
const uploads = service.getContainerClient(config.uploadsContainer);

// A SAS URL gives access to ONE file, for ONE purpose, for a limited time (Valet Key pattern)
async function sasUrl(blobName, permissions, minutes) {
  const blob = uploads.getBlockBlobClient(blobName);
  return blob.generateSasUrl({
    permissions: BlobSASPermissions.parse(permissions),
    startsOn: new Date(Date.now() - 5 * 60 * 1000), // allow for clock differences
    expiresOn: new Date(Date.now() + minutes * 60 * 1000),
    protocol: SASProtocol.Https,
  });
}

// "cw" = create and write only: the holder can upload this file but not read or list anything
function getUploadUrl(blobName) {
  return sasUrl(blobName, "cw", 15);
}

// "r" = read only, for playing the video
function getPlaybackUrl(blobName) {
  return sasUrl(blobName, "r", 60);
}

async function getBlobInfo(blobName) {
  try {
    const props = await uploads.getBlockBlobClient(blobName).getProperties();
    return { size: props.contentLength, contentType: props.contentType };
  } catch (err) {
    if (err.statusCode === 404) return null;
    throw err;
  }
}

async function deleteBlob(blobName) {
  await uploads.getBlockBlobClient(blobName).deleteIfExists();
}

module.exports = { getUploadUrl, getPlaybackUrl, getBlobInfo, deleteBlob };