const { test, describe, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { app, tokenFor } = require("./helpers");
const videos = require("../src/data/videos");
const notifications = require("../src/data/notifications");
const ai = require("../src/ai");

const VIDEO = {
  id: "v1",
  title: "Test video",
  status: "ready",
  creatorId: "owner",
  creatorName: "Owner",
  views: 0,
  likeCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const OWNER = { sub: "owner", role: "user", name: "Owner" };

// Notifications are never sent to the real database in tests
beforeEach(() => {
  mock.method(notifications, "notify", async () => {});
});
afterEach(() => mock.restoreAll());

describe("GET /videos", () => {
  test("caps the page size at 20, however many are asked for", async () => {
    const list = mock.method(videos, "listVideos", async () => ({ items: [], nextCursor: null }));
    const res = await request(app).get("/videos?limit=500");
    assert.equal(res.status, 200);
    assert.equal(list.mock.calls[0].arguments[0].limit, 20);
  });

  test("passes the search text and genre to the database, and ignores unknown genres", async () => {
    const list = mock.method(videos, "listVideos", async () => ({ items: [], nextCursor: null }));

    await request(app).get("/videos?q=dog&genre=Comedy");
    assert.equal(list.mock.calls[0].arguments[0].q, "dog");
    assert.equal(list.mock.calls[0].arguments[0].genre, "Comedy");

    await request(app).get("/videos?q=cat&genre=NotAGenre");
    assert.equal(list.mock.calls[1].arguments[0].genre, undefined);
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

  test("needs a genre and an age rating", async () => {
    const res = await request(app)
      .post("/videos")
      .set("Authorization", `Bearer ${tokenFor()}`)
      .send({ title: "Holiday", contentType: "video/mp4", size: 1000, ageRating: "PG" });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /genre/);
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

  test("saves a safe comment with its sentiment and tells the owner", async () => {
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
    assert.equal(notifications.notify.mock.calls[0].arguments[0].userId, "owner");
    assert.equal(notifications.notify.mock.calls[0].arguments[0].type, "comment");
  });
});

describe("PUT /videos/:id/rating", () => {
  beforeEach(() => {
    mock.method(videos, "getVideo", async () => VIDEO);
  });

  test("rejects a rating above 5", async () => {
    const res = await request(app)
      .put("/videos/v1/rating")
      .set("Authorization", `Bearer ${tokenFor()}`)
      .send({ stars: 6 });
    assert.equal(res.status, 400);
  });

  test("the person who posted a video can't rate it", async () => {
    const save = mock.method(videos, "setRating", async () => ({ average: 5, count: 1 }));
    const res = await request(app)
      .put("/videos/v1/rating")
      .set("Authorization", `Bearer ${tokenFor(OWNER)}`)
      .send({ stars: 5 });
    assert.equal(res.status, 403);
    assert.equal(save.mock.callCount(), 0);
  });

  test("only the owner can see who rated it", async () => {
    mock.method(videos, "listRatings", async () => [{ userName: "Sam", stars: 4 }]);

    const stranger = await request(app).get("/videos/v1/ratings").set("Authorization", `Bearer ${tokenFor()}`);
    assert.equal(stranger.status, 403);

    const owner = await request(app).get("/videos/v1/ratings").set("Authorization", `Bearer ${tokenFor(OWNER)}`);
    assert.equal(owner.status, 200);
    assert.equal(owner.body[0].userName, "Sam");
  });
});

describe("Likes and deleting", () => {
  beforeEach(() => {
    mock.method(videos, "getVideo", async () => VIDEO);
  });

  test("liking needs the user to be signed in", async () => {
    const res = await request(app).put("/videos/v1/like");
    assert.equal(res.status, 401);
  });

  test("a new like is counted and the owner is told", async () => {
    mock.method(videos, "addLike", async () => ({ liked: true, likeCount: 1, created: true }));
    const res = await request(app).put("/videos/v1/like").set("Authorization", `Bearer ${tokenFor()}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { liked: true, likeCount: 1 });
    assert.equal(notifications.notify.mock.calls[0].arguments[0].type, "like");
  });

  test("only the owner can delete a video", async () => {
    const remove = mock.method(videos, "deleteVideo", async () => {});
    const res = await request(app).delete("/videos/v1").set("Authorization", `Bearer ${tokenFor()}`);
    assert.equal(res.status, 403);
    assert.equal(remove.mock.callCount(), 0);
  });
});
