import { useEffect, useState } from "react";
import { api } from "../../api/client";
import VideoCard from "../../components/VideoCard/VideoCard";
import "./Feed.css";

const PAGE_SIZE = 6;

export default function Feed() {
  const [videos, setVideos] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadPage(nextCursor) {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ limit: PAGE_SIZE });
      if (nextCursor) query.set("cursor", nextCursor);
      const page = await api(`/videos?${query}`);
      setVideos((prev) => (nextCursor ? [...prev, ...page.items] : page.items));
      setCursor(page.nextCursor);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPage(null);
  }, []);

  return (
    <section>
      <h1 className="feed-heading">Latest videos</h1>
      {error && <p className="error-message">{error}</p>}
      {!loading && !error && videos.length === 0 && (
        <p className="page-message">No videos yet. Creators can upload the first one.</p>
      )}
      <div className="feed-grid">
        {videos.map((video) => (
          <VideoCard key={video.id} video={video} />
        ))}
      </div>
      {cursor && (
        <button type="button" className="feed-more" onClick={() => loadPage(cursor)} disabled={loading}>
          {loading ? "Loading..." : "Load more"}
        </button>
      )}
    </section>
  );
}