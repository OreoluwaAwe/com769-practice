import { api } from "./client";

// Count each video once per visit, the first time it starts playing
const counted = new Set();

export function recordView(videoId) {
  if (!videoId || counted.has(videoId)) return;
  counted.add(videoId);
  api(`/videos/${videoId}/view`, { method: "POST" }).catch(() => {
    counted.delete(videoId); // try again next time it plays
  });
}
