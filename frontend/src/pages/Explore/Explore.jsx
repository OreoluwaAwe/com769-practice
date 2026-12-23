import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../api/client";
import { GENRES } from "../../constants";
import VideoCard, { VideoCardSkeleton } from "../../components/VideoCard/VideoCard";
import { SearchIcon } from "../../components/Icons";
import "./Explore.css";

const RESULTS = 20;

export default function Explore() {
  // The search lives in the address bar (?q=dog&genre=Comedy), so results can be shared and reloaded
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const genre = params.get("genre") ?? "";
  const key = `${q}|${genre}`;

  const [draft, setDraft] = useState(q);
  const [result, setResult] = useState({ key: null, items: [], ms: 0, error: "" });
  const loading = result.key !== key; // still waiting for the results of the current search

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams({ limit: RESULTS });
    if (q) query.set("q", q);
    if (genre) query.set("genre", genre);
    const started = performance.now();

    api(`/videos?${query}`)
      .then((page) => {
        if (!cancelled) setResult({ key, items: page.items, ms: Math.round(performance.now() - started), error: "" });
      })
      .catch((err) => {
        if (!cancelled) setResult({ key, items: [], ms: 0, error: err.message });
      });
    return () => {
      cancelled = true;
    };
  }, [key, q, genre]);

  function search(nextQ, nextGenre) {
    const next = {};
    if (nextQ.trim()) next.q = nextQ.trim();
    if (nextGenre) next.genre = nextGenre;
    setParams(next);
  }

  function handleSubmit(event) {
    event.preventDefault();
    search(draft, genre);
  }

  function clearAll() {
    setDraft("");
    search("", "");
  }

  const filtered = Boolean(q || genre);

  return (
    <section className="explore">
      <header className="explore-header">
        <h1>Explore</h1>
        <form className="explore-search" role="search" onSubmit={handleSubmit}>
          <SearchIcon className="explore-search-icon" width={20} height={20} />
          <label className="visually-hidden" htmlFor="explore-q">Search videos by title</label>
          <input
            id="explore-q"
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Search videos by title"
            maxLength={100}
          />
          <button type="submit">Search</button>
        </form>
      </header>

      <div className="explore-genres" role="group" aria-label="Filter by genre">
        <button
          type="button"
          className={genre ? "explore-genre" : "explore-genre explore-genre-on"}
          aria-pressed={!genre}
          onClick={() => search(q, "")}
        >
          All
        </button>
        {GENRES.map((g) => (
          <button
            key={g}
            type="button"
            className={genre === g ? "explore-genre explore-genre-on" : "explore-genre"}
            aria-pressed={genre === g}
            onClick={() => search(q, genre === g ? "" : g)}
          >
            {g}
          </button>
        ))}
      </div>

      <p className="explore-summary" aria-live="polite">
        {loading
          ? "Searching..."
          : result.error
            ? ""
            : `${result.items.length} video${result.items.length === 1 ? "" : "s"} found in ${result.ms} ms`}
        {filtered && !loading && (
          <button type="button" className="btn-ghost explore-clear" onClick={clearAll}>Clear search</button>
        )}
      </p>

      {result.error && !loading && <p className="error-message">{result.error}</p>}

      {loading ? (
        <div className="explore-grid">
          {Array.from({ length: 8 }, (_, i) => <VideoCardSkeleton key={i} />)}
        </div>
      ) : result.items.length === 0 && !result.error ? (
        <div className="empty-state">
          <h2>{filtered ? "No videos match" : "No videos yet"}</h2>
          <p>{filtered ? "Try another word or genre." : "Be the first to post one."}</p>
          {filtered ? (
            <button type="button" className="btn-ghost" onClick={clearAll}>Show all videos</button>
          ) : (
            <Link to="/upload" className="btn">Post a video</Link>
          )}
        </div>
      ) : (
        <div className="explore-grid">
          {result.items.map((video) => <VideoCard key={video.id} video={video} />)}
        </div>
      )}
    </section>
  );
}
