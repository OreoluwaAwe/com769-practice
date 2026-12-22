// k6 load test for the video feed: the busiest endpoint in a TikTok-style app.
//
// Ramp:   k6 run -e LABEL=before loadtest/feed.js
// Steady: k6 run -e LABEL=release -e STEADY=1 loadtest/feed.js
import http from "k6/http";
import { check, sleep } from "k6";
import { Rate } from "k6/metrics";
import { textSummary } from "https://jslib.k6.io/k6-summary/0.0.2/index.js";

const API = __ENV.API_URL || "https://scalable-api.wittydesert-b94cbb58.francecentral.azurecontainerapps.io";
const LABEL = __ENV.LABEL || "run";

const cacheHits = new Rate("cache_hits");
const throttled = new Rate("throttled_or_server_errors");

const thresholds = {
  http_req_failed: ["rate<0.01"], // fewer than 1% of requests may fail
  http_req_duration: ["p(95)<800"], // 95% of requests under 800 ms
};

export const options = __ENV.STEADY
  ? { vus: 20, duration: "4m", thresholds }
  : {
      stages: [
        { duration: "30s", target: 20 }, // warm up
        { duration: "1m", target: 50 },
        { duration: "1m", target: 100 }, // peak: 100 people scrolling at once
        { duration: "30s", target: 0 }, // cool down
      ],
      thresholds,
    };

export default function () {
  const res = http.get(`${API}/videos?limit=6`, { tags: { endpoint: "feed" } });
  check(res, { "status is 200": (r) => r.status === 200 });
  cacheHits.add(res.headers["X-Cache"] === "HIT");
  throttled.add(res.status >= 500 || res.status === 429);
  sleep(1); // each virtual user waits 1 second between requests, like a person scrolling
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: " ", enableColors: true }),
    [`loadtest/results/${LABEL}.json`]: JSON.stringify(data, null, 2),
  };
}