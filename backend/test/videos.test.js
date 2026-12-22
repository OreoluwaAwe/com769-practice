const { test, describe, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { app, tokenFor } = require("./helpers");
const videos = require("../src/data/videos");
const ai = require("../src/ai");

const VIDEO = {
  id: "v1",
  title: "Test video",
  status: "ready",
  creatorId: "owner",
  creatorName: "Owner",
  views: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
};

afterEach(() => mock.restoreAll());

describe("GET /videos", () => {
  test("caps the page size at 20, however many are asked for", async () => {
    const list = mock.method(videos, "listVideos", async () => ({ items: [], nextCursor: null }));
    const res = await request(app).get("/videos?limit=500");
    assert.equal(res.status, 200);
    assert.equal(list.mock.calls[0].arguments[0].limit, 20);
  });
});

describe("POST /videos", () => {
  test("needs the user to be signed in", async () => {
    const res = await request(app).post("/videos").send({ title: "x" });
    assert.equal(res.status, 401);
  });

  test("rejects files that aren't video", async () => {
    const res = await request(app)
      .post("/videos")
      .set("Authorization", `Bearer ${tokenFor()}`)
      .send({ title: "Holiday", contentType: "image/png", size: 1000 });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /MP4, MOV or WebM/);
  });
});

describe("POST /videos/:id/comments", () => {
  beforeEach(() => {
    mock.method(videos, "getVideo", async () => VIDEO);
  });

  test("blocks a harmful comment and doesn't save it", async () => {
    mock.method(ai, "checkSafety", async () => ({
      checked: true,
      blocked: true,
      worst: 6,
      categories: [{ category: "Violence", severity: 6 }],
    }));
    mock.method(ai, "analyseSentiment", async () => ({ label: "negative", scores: {} }));
    const add = mock.method(videos, "addComment", async (c) => c);

    const res = await request(app)
      .post("/videos/v1/comments")
      .set("Authorization", `Bearer ${tokenFor()}`)
      .send({ text: "something harmful" });

    assert.equal(res.status, 422);
    assert.equal(add.mock.callCount(), 0);
  });

  test("pauses comments when the safety service is down (fails closed)", async () => {
    mock.method(ai, "checkSafety", async () => {
      throw new Error("timeout");
    });
    mock.method(ai, "analyseSentiment", async () => null);
    const add = mock.method(videos, "addComment", async (c) => c);

    const res = await request(app)
      .post("/videos/v1/comments")
      .set("Authorization", `Bearer ${tokenFor()}`)
      .send({ text: "hello" });

    assert.equal(res.status, 503);
    assert.equal(add.mock.callCount(), 0);
  });

  test("saves a safe comment with its sentiment", async () => {
    mock.method(ai, "checkSafety", async () => ({ checked: true, blocked: false, worst: 0, categories: [] }));
    mock.method(ai, "analyseSentiment", async () => ({ label: "positive", scores: { positive: 0.98 } }));
    mock.method(videos, "addComment", async (c) => ({ id: "c1", ...c }));

    const res = await request(app)
      .post("/videos/v1/comments")
      .set("Authorization", `Bearer ${tokenFor()}`)
      .send({ text: "Brilliant!" });

    assert.equal(res.status, 201);
    assert.equal(res.body.sentiment, "positive");
    assert.equal(res.body.userName, "Test User");
  });
});

describe("PUT /videos/:id/rating", () => {
  test("rejects a rating above 5", async () => {
    mock.method(videos, "getVideo", async () => VIDEO);
    const res = await request(app)
      .put("/videos/v1/rating")
      .set("Authorization", `Bearer ${tokenFor()}`)
      .send({ stars: 6 });
    assert.equal(res.status, 400);
  });
});