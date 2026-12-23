import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { api } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { formatCount, formatDate } from "../../constants";
import "./MyVideos.css";

const STATUS_LABELS = { uploading: "Uploading", processing: "Processing", ready: "Live", failed: "Failed" };

export default function MyVideos() {
  const { user, token, logout } = useAuth();
  const location = useLocation();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(location.state?.deleted ? `Deleted "${location.state.deleted}".` : "");

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api("/videos/mine", { token })
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 401) logout();
        setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [token, logout]);

  if (!user) {
    return (
      <div className="empty-state">
        <h2>Sign in to see your videos</h2>
        <Link to="/login" className="btn">Sign in</Link>
      </div>
    );
  }

  async function handleDelete(video) {
    if (!window.confirm(`Delete "${video.title}"? This removes the video, its comments and ratings for good.`)) return;
    setError("");
    try {
      await api(`/videos/${video.id}`, { method: "DELETE", token });
      setData((prev) => {
        const items = prev.items.filter((v) => v.id !== video.id);
        return {
          items,
          totals: {
            ...prev.totals,
            videos: items.length,
            views: prev.totals.views - (video.views ?? 0),
            likes: prev.totals.likes - (video.likeCount ?? 0),
          },
        };
      });
      setNotice(`Deleted "${video.title}".`);
    } catch (err) {
      setError(err.message);
    }
  }

  const items = data?.items ?? [];
  const totals = data?.totals;
  const topViews = Math.max(1, ...items.map((v) => v.views ?? 0));
  const stats = totals
    ? [
        { label: "Videos", value: formatCount(totals.videos) },
        { label: "Views", value: formatCount(totals.views) },
        { label: "Likes", value: formatCount(totals.likes) },
        { label: "Average rating", value: totals.averageRating ? `${totals.averageRating}★` : "–" },
      ]
    : [];

  return (
    <section className="mine">
      <header className="mine-header">
        <div>
          <h1>{user.displayName}</h1>
          <p className="page-message">Your videos and how they're doing</p>
        </div>
        <Link to="/upload" className="btn">Post a video</Link>
      </header>

      {notice && <p className="success-message" role="status">{notice}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}

      <div className="mine-stats">
        {totals
          ? stats.map((s) => (
              <div key={s.label} className="mine-stat">
                <span className="mine-stat-value">{s.value}</span>
                <span className="mine-stat-label">{s.label}</span>
              </div>
            ))
          : Array.from({ length: 4 }, (_, i) => <div key={i} className="mine-stat skeleton" style={{ height: 92 }} />)}
      </div>

      {data && items.length === 0 && (
        <div className="empty-state">
          <h2>You haven't posted anything yet</h2>
          <p>Your videos, their views, likes and ratings will appear here.</p>
          <Link to="/upload" className="btn">Post your first video</Link>
        </div>
      )}

      {items.length > 0 && (
        <>
          <section className="mine-chart" aria-labelledby="views-heading">
            <h2 id="views-heading">Views per video</h2>
            <ul>
              {items.slice(0, 10).map((v) => (
                <li key={v.id}>
                  <span className="mine-chart-title">{v.title}</span>
                  <span className="mine-chart-track">
                    <span className="mine-chart-bar" style={{ width: `${((v.views ?? 0) / topViews) * 100}%` }} />
                  </span>
                  <span className="mine-chart-value">{formatCount(v.views)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="list-heading">
            <h2 id="list-heading" className="mine-list-heading">All videos</h2>
            <ul className="mine-list">
              {items.map((v) => (
                <li key={v.id} className="mine-row">
                  <Link to={`/videos/${v.id}`} className="mine-thumb">
                    {v.thumbnailUrl && <img src={v.thumbnailUrl} alt="" loading="lazy" />}
                  </Link>
                  <div className="mine-info">
                    <Link to={`/videos/${v.id}`} className="mine-title">{v.title}</Link>
                    <p className="mine-meta">
                      <span className={`chip mine-status mine-status-${v.status}`}>{STATUS_LABELS[v.status] ?? v.status}</span>
                      {v.genre && <span className="chip">{v.genre}</span>}
                      {v.ageRating && <span className="chip chip-age">{v.ageRating}</span>}
                      <span>{formatDate(v.createdAt)}</span>
                    </p>
                  </div>
                  <dl className="mine-numbers">
                    <div><dt>Views</dt><dd>{formatCount(v.views)}</dd></div>
                    <div><dt>Likes</dt><dd>{formatCount(v.likeCount)}</dd></div>
                    <div><dt>Comments</dt><dd>{formatCount(v.commentCount)}</dd></div>
                    <div>
                      <dt>Rating</dt>
                      <dd>{v.rating?.count ? `${v.rating.average}★ (${v.rating.count})` : "–"}</dd>
                    </div>
                  </dl>
                  <div className="mine-actions">
                    <Link to={`/videos/${v.id}`} className="btn btn-ghost">Who rated</Link>
                    <button type="button" className="btn-danger" onClick={() => handleDelete(v)}>Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </section>
  );
}
