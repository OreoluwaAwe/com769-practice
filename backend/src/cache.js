// A small in-memory cache with a time limit, used in the cache-aside pattern:
// check the cache first; on a miss, load from the database and keep the result for a few seconds.
//
// Each copy of the API has its own cache, so copies may briefly disagree. For a feed, a few
// seconds out of date is fine (eventual consistency). A shared cache such as Redis would fix this.

const MAX_ENTRIES = 500;
const entries = new Map(); // key -> { value, expires }
const inFlight = new Map(); // key -> Promise, so 100 simultaneous misses cause ONE database query

function readFresh(key) {
  const entry = entries.get(key);
  if (!entry) return undefined;
  if (entry.expires <= Date.now()) {
    entries.delete(key);
    return undefined;
  }
  return entry.value;
}

function store(key, value, ttlMs) {
  if (entries.size >= MAX_ENTRIES) entries.delete(entries.keys().next().value); // drop the oldest
  entries.set(key, { value, expires: Date.now() + ttlMs });
}

async function getOrLoad(key, ttlMs, load) {
  if (ttlMs <= 0) return { value: await load(), hit: false }; // caching switched off

  const cached = readFresh(key);
  if (cached !== undefined) return { value: cached, hit: true };

  // Someone else is already loading this key: wait for their result (prevents a cache stampede)
  if (inFlight.has(key)) return { value: await inFlight.get(key), hit: true };

  const loading = (async () => {
    try {
      const value = await load();
      if (value !== null && value !== undefined) store(key, value, ttlMs); // never cache "not found"
      return value;
    } finally {
      inFlight.delete(key);
    }
  })();
  inFlight.set(key, loading);
  return { value: await loading, hit: false };
}

function clear() {
  entries.clear();
  inFlight.clear();
}

module.exports = { getOrLoad, clear };