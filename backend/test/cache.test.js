const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const cache = require("../src/cache");

beforeEach(() => cache.clear());

test("loads once, then serves from the cache", async () => {
  let loads = 0;
  const load = async () => ++loads;

  const first = await cache.getOrLoad("k", 1000, load);
  const second = await cache.getOrLoad("k", 1000, load);

  assert.deepEqual(first, { value: 1, hit: false });
  assert.deepEqual(second, { value: 1, hit: true });
  assert.equal(loads, 1);
});

test("100 requests at once cause only one load (no cache stampede)", async () => {
  let loads = 0;
  const slowLoad = async () => {
    loads++;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return "page";
  };

  const results = await Promise.all(Array.from({ length: 100 }, () => cache.getOrLoad("feed", 1000, slowLoad)));

  assert.equal(loads, 1);
  assert.ok(results.every((r) => r.value === "page"));
});

test("expires after its time limit", async () => {
  let loads = 0;
  const load = async () => ++loads;

  await cache.getOrLoad("k", 10, load);
  await new Promise((resolve) => setTimeout(resolve, 25));
  const later = await cache.getOrLoad("k", 10, load);

  assert.equal(later.hit, false);
  assert.equal(loads, 2);
});

test("a time limit of 0 switches caching off", async () => {
  let loads = 0;
  await cache.getOrLoad("k", 0, async () => ++loads);
  await cache.getOrLoad("k", 0, async () => ++loads);
  assert.equal(loads, 2);
});

test("never caches a missing result", async () => {
  let loads = 0;
  await cache.getOrLoad("k", 1000, async () => (loads++, null));
  await cache.getOrLoad("k", 1000, async () => (loads++, null));
  assert.equal(loads, 2);
});