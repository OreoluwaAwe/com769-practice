import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import "./VideoPage.css";

const STARS = [1, 2, 3, 4, 5];
const CHECK_EVERY_MS = 5000;
const EMPTY_MOOD = { positive: 0, neutral: 0, negative: 0, mixed: 0 };
const MOOD_LABELS = { positive: "Positive", neutral: "Neutral", negative: "Negative", mixed: "Mixed" };

function describeMood(mood) {
  const total = Object.values(mood).reduce((a, b) => a + b, 0);
  if (!total) return null;
  return Object.entries(mood)
    .filter(([, count]) => count > 0)
    .map(([label, count]) => `${count} ${MOOD_LABELS[label].toLowerCase()}`)
    .join(" · ");
}

export default function VideoPage() {
  const { id } = useParams();
  const { user, token, logout } = useAuth();
  const [video, setVideo] = useState(null);
  const [comments, setComments] = useState([]);
  const [rating, setRating] = useState({ average: null, count: 0 });
  const [mood, setMood] = useState(EMPTY_MOOD);
  const [commentText, setCommentText] = useState("");
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);

  // First load: the video and its comments together
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [v, c] = await Promise.all([api(`/videos/${id}`), api(`/videos/${id}/comments`)]);
        if (cancelled) return;
        setVideo(v);
        setRating(v.rating);
        setMood(v.sentiment ?? EMPTY_MOOD);
        setComments(c);
      } catch (err) {
        if (!cancelled) err.status === 404 ? setNotFound(true) : setError(err.message);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [id]);

  // While the worker is converting it, check back every few seconds
  const status = video?.status;
  useEffect(() => {
    if (status !== "processing" && status !== "uploading") return;
    const timer = setInterval(async () => {
      try {
        const v = await api(`/videos/${id}`);
        setVideo(v);
      } catch {
        // ignore a missed check; the next one will try again
      }
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [id, status]);

  function handleAuthError(err) {
    if (err.status === 401) {
      logout();
      setError("Your session has ended. Sign in again to continue.");
    } else {
      setError(err.message);
    }
  }

  async function handleRate(stars) {
    setError("");
    try {
      setRating(await api(`/videos/${id}/rating`, { method: "PUT", body: { stars }, token }));
    } catch (err) {
      handleAuthError(err);
    }
  }

  async function handleComment(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const comment = await api(`/videos/${id}/comments`, { method: "POST", body: { text: commentText }, token });
      setComments((prev) => [comment, ...prev]);
      if (comment.sentiment in EMPTY_MOOD) {
        setMood((prev) => ({ ...prev, [comment.sentiment]: prev[comment.sentiment] + 1 }));
      }
      setCommentText("");
    } catch (err) {
      handleAuthError(err);
    } finally {
      setBusy(false);
    }
  }

  if (notFound) return <p className="page-message">This video doesn't exist. <Link to="/">Back to the feed</Link></p>;
  if (!video) return <p className="page-message">{error || "Loading..."}</p>;

  let playerMessage = "";
  if (video.status === "uploading") playerMessage = "This video is still uploading.";
  else if (video.status === "processing") playerMessage = "Converting your video. This page updates by itself when it's ready.";
  else if (video.status === "failed") playerMessage = "This video couldn't be converted. Try posting it again.";
  else if (!video.playbackUrl) playerMessage = "This sample has no video file.";

  const moodText = describeMood(mood);

  return (
    <article className="video-page">
      <div className="video-page-player">
        {playerMessage ? (
          <span className="video-page-placeholder">{playerMessage}</span>
        ) : (
          <video
            className="video-page-video"
            src={video.playbackUrl}
            poster={video.thumbnailUrl ?? undefined}
            controls
            playsInline
            preload="metadata"
          />
        )}
      </div>

      <div className="video-page-details">
        <h1>{video.title}</h1>
        <p className="video-page-meta">{video.creatorName} · {video.views} views</p>
        {video.description && <p>{video.description}</p>}

        <section className="video-page-rating" aria-label="Rating">
          <p>
            {rating.count
              ? `${rating.average} out of 5 from ${rating.count} rating${rating.count === 1 ? "" : "s"}`
              : "No ratings yet"}
          </p>
          {user ? (
            <div className="video-page-stars">
              {STARS.map((n) => (
                <button key={n} type="button" onClick={() => handleRate(n)} aria-label={`Rate ${n} out of 5`}>
                  {n}★
                </button>
              ))}
            </div>
          ) : (
            <p className="page-message"><Link to="/login">Sign in</Link> to rate and comment.</p>
          )}
        </section>

        {error && <p className="error-message">{error}</p>}

        <section className="video-page-comments">
          <h2>Comments</h2>
          {moodText && <p className="video-page-mood">How viewers feel: {moodText}</p>}
          {user && (
            <form onSubmit={handleComment} className="video-page-comment-form">
              <textarea
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Add a comment"
                required
              />
              <button type="submit" disabled={busy || !commentText.trim()}>
                {busy ? "Checking..." : "Post comment"}
              </button>
            </form>
          )}
          {comments.length === 0 ? (
            <p className="page-message">No comments yet.</p>
          ) : (
            <ul className="video-page-comment-list">
              {comments.map((c) => (
                <li key={c.id}>
                  <div className="video-page-comment-head">
                    <strong>{c.userName}</strong>
                    {c.sentiment && (
                      <span className={`video-page-sentiment video-page-sentiment-${c.sentiment}`}>
                        {MOOD_LABELS[c.sentiment] ?? c.sentiment}
                      </span>
                    )}
                  </div>
                  <p>{c.text}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </article>
  );
}