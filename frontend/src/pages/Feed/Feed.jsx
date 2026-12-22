import { useEffect, useState } from "react";
import { api } from "../../api/client";
import VideoCard from "../../components/VideoCard/VideoCard";
import "./Feed.css";

const PAGE_SIZE = 6;

function feedUrl(cursor) {
  const query = new URLSearchParams({ limit: PAGE_SIZE });
  if (cursor) query.set("cursor", cursor);
  return `/videos?${query}`;
}

export default function Feed() {
  const [videos, setVideos] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true); // start loading: the first page is fetched straight away
  const [error, setError] = useState("");

  // First page: state only changes when the response arrives, never synchronously in the effect
  useEffect(() => {
    let cancelled = false;
    api(feedUrl(null))
      .then((page) => {
        if (cancelled) return;
        setVideos(page.items);
        setCursor(page.nextCursor);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Later pages: started by the "Load more" button, so setting state here is fine
  async function loadMore() {
    setLoading(true);
    setError("");
    try {
      const page = await api(feedUrl(cursor));
      setVideos((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section>
      <h1 className="feed-heading">Latest videos</h1>
      {error && <p className="error-message">{error}</p>}
      {loading && videos.length === 0 && <p className="page-message">Loading videos...</p>}
      {!loading && !error && videos.length === 0 && (
        <p className="page-message">No videos yet. Be the first to post one.</p>
      )}
      <div className="feed-grid">
        {videos.map((video) => (
          <VideoCard key={video.id} video={video} />
        ))}
      </div>
      {cursor && (
        <button type="button" className="feed-more" onClick={loadMore} disabled={loading}>
          {loading ? "Loading..." : "Load more"}
        </button>
      )}
    </section>
  );
}