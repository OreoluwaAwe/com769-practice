const { QueueClient } = require("@azure/storage-queue");
const { BlobServiceClient } = require("@azure/storage-blob");
const { CosmosClient } = require("@azure/cosmos");
const { spawn } = require("child_process");
const { randomUUID } = require("crypto");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

const config = {
  storageConnectionString: required("STORAGE_CONNECTION_STRING"),
  cosmosConnectionString: required("COSMOS_CONNECTION_STRING"),
  cosmosDatabase: process.env.COSMOS_DATABASE || "videoapp",
  uploadsContainer: process.env.UPLOADS_CONTAINER || "uploads",
  mediaContainer: process.env.MEDIA_CONTAINER || "media",
  queueName: process.env.QUEUE_NAME || "video-jobs",
};

const VISIBILITY_SECONDS = 600; // a taken job stays hidden for 10 minutes while we work on it
const MAX_ATTEMPTS = 3; // after this many failures, give up and mark the video failed
const IDLE_WAIT_MS = 5000; // how long to wait before checking an empty queue again

const blobs = BlobServiceClient.fromConnectionString(config.storageConnectionString);
const uploads = blobs.getContainerClient(config.uploadsContainer);
const media = blobs.getContainerClient(config.mediaContainer);
const queue = new QueueClient(config.storageConnectionString, config.queueName);
const database = new CosmosClient(config.cosmosConnectionString).database(config.cosmosDatabase);
const videos = database.container("videos");
const notifications = database.container("notifications"); // partition key /userId

let stopping = false;
process.on("SIGTERM", () => {
  stopping = true;
  log("Asked to stop: finishing the current job first");
});

function log(message) {
  console.log(`${new Date().toISOString()} worker=${os.hostname()} ${message}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
    let errors = "";
    child.stderr.on("data", (chunk) => (errors += chunk));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}: ${errors.slice(-500)}`))
    );
  });
}

async function readVideo(id) {
  try {
    const { resource } = await videos.item(id, id).read();
    return resource ?? null;
  } catch (err) {
    if (err.code === 404) return null;
    throw err;
  }
}

async function updateVideo(id, changes) {
  const operations = Object.entries(changes).map(([key, value]) => ({ op: "set", path: `/${key}`, value }));
  await videos.item(id, id).patch(operations);
}

// Tell the person who posted the video that it's ready (or failed). Never stops the job if it fails.
async function notifyOwner(video, type) {
  if (!video?.creatorId || video.creatorId === "sample") return;
  try {
    await notifications.items.create({
      id: randomUUID(),
      userId: video.creatorId,
      type,
      actorName: null,
      videoId: video.id,
      videoTitle: video.title,
      stars: null,
      text: null,
      read: false,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    log(`Notification not saved for ${video.id}: ${err.message}`);
  }
}

async function convert(video) {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), `job-${video.id}-`));
  const input = path.join(workDir, "input");
  const output = path.join(workDir, "video.mp4");
  const thumbnail = path.join(workDir, "thumb.jpg");

  try {
    await uploads.getBlobClient(video.blobName).downloadToFile(input);
    const started = Date.now();

    // H.264 video and AAC audio play in every browser. Shrink to fit 720x1280, keeping the shape.
    // +faststart puts the index at the front so playback starts before the whole file downloads.
    await runFfmpeg([
      "-i", input,
      "-vf", "scale=w='min(720,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "26",
      "-c:a", "aac", "-b:a", "128k",
      "-movflags", "+faststart",
      output,
    ]);

    // Thumbnail from 1 second in; very short clips fall back to the first frame
    const thumbArgs = (at) => ["-ss", at, "-i", input, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", thumbnail];
    await runFfmpeg(thumbArgs("1")).catch(() => runFfmpeg(thumbArgs("0")));

    const playbackBlob = `${video.id}/video.mp4`;
    const thumbnailBlob = `${video.id}/thumb.jpg`;
    await media.getBlockBlobClient(playbackBlob).uploadFile(output, {
      blobHTTPHeaders: { blobContentType: "video/mp4", blobCacheControl: "public, max-age=31536000, immutable" },
    });
    await media.getBlockBlobClient(thumbnailBlob).uploadFile(thumbnail, {
      blobHTTPHeaders: { blobContentType: "image/jpeg", blobCacheControl: "public, max-age=31536000, immutable" },
    });

    await updateVideo(video.id, {
      status: "ready",
      playbackBlob,
      thumbnailBlob,
      processedAt: new Date().toISOString(),
      processingSeconds: Math.round((Date.now() - started) / 100) / 10,
      processedBy: os.hostname(),
    });
    await notifyOwner(video, "ready");
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

async function handle(message) {
  let job;
  try {
    job = JSON.parse(message.messageText);
  } catch {
    log(`Deleting a job that isn't valid JSON: ${message.messageId}`);
    await queue.deleteMessage(message.messageId, message.popReceipt);
    return;
  }

  log(`Started ${job.videoId} (attempt ${message.dequeueCount})`);
  try {
    const video = await readVideo(job.videoId);
    if (!video) {
      log(`Video ${job.videoId} no longer exists: skipping`);
    } else if (video.status === "ready") {
      log(`Video ${job.videoId} is already ready: skipping`); // safe if the same job arrives twice
    } else {
      await convert(video);
      log(`Finished ${job.videoId}`);
    }
    await queue.deleteMessage(message.messageId, message.popReceipt);
  } catch (err) {
    log(`Failed ${job.videoId}: ${err.message}`);
    if (message.dequeueCount >= MAX_ATTEMPTS) {
      await updateVideo(job.videoId, { status: "failed", failureReason: err.message.slice(0, 300) }).catch(() => {});
      await notifyOwner(await readVideo(job.videoId).catch(() => null), "failed");
      await queue.deleteMessage(message.messageId, message.popReceipt);
      log(`Gave up on ${job.videoId} after ${MAX_ATTEMPTS} attempts`);
    }
    // Otherwise leave the job: it reappears after the visibility timeout and any worker can retry it
  }
}

async function main() {
  await queue.createIfNotExists();
  log(`Waiting for jobs on "${config.queueName}"`);

  while (!stopping) {
    try {
      const { receivedMessageItems } = await queue.receiveMessages({
        numberOfMessages: 1,
        visibilityTimeout: VISIBILITY_SECONDS,
      });
      if (receivedMessageItems.length === 0) {
        await sleep(IDLE_WAIT_MS);
        continue;
      }
      await handle(receivedMessageItems[0]);
    } catch (err) {
      log(`Queue error: ${err.message}. Retrying shortly.`);
      await sleep(IDLE_WAIT_MS);
    }
  }
  log("Stopped");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});