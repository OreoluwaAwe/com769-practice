import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../api/client";
import { recordView } from "../../api/views";
import { useAuth } from "../../context/AuthContext";
import { formatCount, formatDate } from "../../constants";
import { HeartIcon, StarIcon } from "../../components/Icons";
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

function Stars({ value, size = 18 }) {
  return (
    <span className="stars-static" aria-label={`${value} out of 5`}>
      {STARS.map((n) => (
        <StarIcon key={n} filled={n <= value} width={size} height={size} />
      ))}
    </span>
  );
}

export default function VideoPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, token, logout } = useAuth();
  const [video, setVideo] = useState(null);
  const [comments, setComments] = useState([]);
  const [raters, setRaters] = useState([]);
  const [commentText, setCommentText] = useState("");
  const [hoverStars, setHoverStars] = useState(0);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);

  // First load: the video and its comments together. Signed in, the video also says
  // whether you liked it, your own rating, and whether it's yours.
  useEffect(() => {
    let cancelled = false;
    Promise.all([api(`/videos/${id}`, { token }), api(`/videos/${id}/comments`)])
      .then(([v, c]) => {
        if (cancelled) return;
        setVideo(v);
        setComments(c);
      })
      .catch((err) => {
        if (!cancelled) err.status === 404 ? setNotFound(true) : setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [id, token]);

  // Your own video: load the list of people who rated it
  const isOwner = Boolean(video?.isOwner);
  useEffect(() => {
    if (!isOwner || !token) return;
    let cancelled = false;
    api(`/videos/${id}/ratings`, { token })
      .then((list) => {
        if (!cancelled) setRaters(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id, token, isOwner]);

  // While the worker is converting it, check back every few seconds
  const status = video?.status;
  useEffect(() => {
    if (status !== "processing" && status !== "uploading") return;
    const timer = setInterval(() => {
      api(`/videos/${id}`, { token })
        .then(setVideo)
        .catch(() => {}); // ignore a missed check; the next one will try again
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [id, status, token]);

  function handleError(err) {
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
      const result = await api(`/videos/${id}/rating`, { method: "PUT", body: { stars }, token });
      setVideo((v) => ({ ...v, rating: { average: result.average, count: result.count }, myRating: result.myRating }));
    } catch (err) {
      handleError(err);
    }
  }

  async function handleLike() {
    if (!token) {
      navigate("/login", { state: { from: `/videos/${id}` } });
      return;
    }
    const wasLiked = video.liked;
    setVideo((v) => ({ ...v, liked: !wasLiked, likeCount: Math.max(0, (v.likeCount ?? 0) + (wasLiked ? -1 : 1)) }));
    try {
      const result = await api(`/videos/${id}/like`, { method: wasLiked ? "DELETE" : "PUT", token });
      setVideo((v) => ({ ...v, liked: result.liked, likeCount: result.likeCount }));
    } catch (err) {
      setVideo((v) => ({ ...v, liked: wasLiked, likeCount: Math.max(0, (v.likeCount ?? 0) + (wasLiked ? 1 : -1)) }));
      handleError(err);
    }
  }

  async function handleComment(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const comment = await api(`/videos/${id}/comments`, { method: "POST", body: { text: commentText }, token });
      setComments((prev) => [comment, ...prev]);
      setVideo((v) => {
        const sentiment = { ...(v.sentiment ?? EMPTY_MOOD) };
        if (comment.sentiment in sentiment) sentiment[comment.sentiment] += 1;
        return { ...v, sentiment, commentCount: (v.commentCount ?? 0) + 1 };
      });
      setCommentText("");
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Delete "${video.title}"? This removes the video, its comments and ratings for good.`)) return;
    try {
      await api(`/videos/${id}`, { method: "DELETE", token });
      navigate("/me", { state: { deleted: video.title } });
    } catch (err) {
      handleError(err);
    }
  }

  if (notFound) {
    return (
      <div className="empty-state">
        <h2>This video doesn't exist</h2>
        <p>It may have been deleted by the person who posted it.</p>
        <Link to="/watch" className="btn">Back to the feed</Link>
      </div>
    );
  }
  if (!video) {
    return error ? (
      <p className="error-message">{error}</p>
    ) : (
      <div className="video-page" aria-label="Loading">
        <div className="video-page-player skeleton" />
        <div className="video-page-loading">
          <div className="skeleton" style={{ height: 36, width: "70%" }} />
          <div className="skeleton" style={{ height: 18, width: "40%" }} />
        </div>
      </div>
    );
  }

  let playerMessage = "";
  if (video.status === "uploading") playerMessage = "This video is still uploading.";
  else if (video.status === "processing") playerMessage = "Getting your video ready. This page updates by itself.";
  else if (video.status === "failed") playerMessage = "This video couldn't be converted. Try posting it again.";
  else if (!video.playbackUrl) playerMessage = "This sample has no video file.";

  const rating = video.rating ?? { average: null, count: 0 };
  const moodText = describeMood(video.sentiment ?? EMPTY_MOOD);
  const shownStars = hoverStars || video.myRating || 0;

  return (
    <article className="video-page">
      <div className="video-page-player">
        {playerMessage ? (
          <span className="video-page-placeholder">
            {video.status === "processing" && <span className="video-page-spinner" aria-hidden="true" />}
            {playerMessage}
          </span>
        ) : (
          <video
            className="video-page-video"
            src={video.playbackUrl}
            poster={video.thumbnailUrl ?? undefined}
            controls
            playsInline
            preload="metadata"
            onPlay={() => recordView(video.id)}
          />
        )}
      </div>

      <div className="video-page-details">
        <header className="video-page-header">
          <h1>{video.title}</h1>
          <p className="video-page-meta">
            <strong>@{video.creatorName}</strong> · {formatCount(video.views)} views · {formatDate(video.createdAt)}
          </p>
          <p className="video-page-chips">
            {video.genre && <span className="chip">{video.genre}</span>}
            {video.ageRating && <span className="chip chip-age">Age {video.ageRating}</span>}
          </p>
        </header>

        <div className="video-page-actions">
          <button
            type="button"
            className={video.liked ? "video-page-like video-page-like-on" : "video-page-like"}
            onClick={handleLike}
            aria-pressed={Boolean(video.liked)}
          >
            <HeartIcon filled={video.liked} width={20} height={20} />
            {video.liked ? "Liked" : "Like"} · {formatCount(video.likeCount)}
          </button>
          <p className="video-page-score">
            {rating.count ? (
              <>
                <Stars value={Math.round(rating.average)} /> {rating.average} from {rating.count} rating
                {rating.count === 1 ? "" : "s"}
              </>
            ) : (
              "No ratings yet"
            )}
          </p>
        </div>

        {video.description && <p className="video-page-description">{video.description}</p>}

        <dl className="video-page-facts">
          <div><dt>Publisher</dt><dd>{video.publisher || video.creatorName}</dd></div>
          <div><dt>Producer</dt><dd>{video.producer || video.creatorName}</dd></div>
          <div><dt>Genre</dt><dd>{video.genre || "Not set"}</dd></div>
          <div><dt>Age rating</dt><dd>{video.ageRating || "Not set"}</dd></div>
        </dl>

        {error && <p className="error-message" role="alert">{error}</p>}

        {isOwner ? (
          <section className="video-page-panel" aria-labelledby="owner-heading">
            <div className="video-page-panel-head">
              <h2 id="owner-heading">Your video</h2>
              <button type="button" className="btn-danger" onClick={handleDelete}>Delete video</button>
            </div>
            <p className="page-message">You can't rate your own video. Here's who rated it:</p>
            {raters.length === 0 ? (
              <p className="page-message">Nobody has rated it yet.</p>
            ) : (
              <ul className="video-page-raters">
                {raters.map((r) => (
                  <li key={`${r.userName}-${r.updatedAt}`}>
                    <span className="video-page-rater-name">{r.userName}</span>
                    <Stars value={r.stars} size={16} />
                    <time dateTime={r.updatedAt}>{formatDate(r.updatedAt)}</time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <section className="video-page-panel" aria-labelledby="rate-heading">
            <h2 id="rate-heading">{video.myRating ? "Your rating" : "Rate this video"}</h2>
            {user ? (
              <div className="video-page-stars" onMouseLeave={() => setHoverStars(0)}>
                {STARS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={n <= shownStars ? "video-page-star video-page-star-on" : "video-page-star"}
                    onClick={() => handleRate(n)}
                    onMouseEnter={() => setHoverStars(n)}
                    onFocus={() => setHoverStars(n)}
                    onBlur={() => setHoverStars(0)}
                    aria-label={`Rate ${n} out of 5`}
                    aria-pressed={video.myRating === n}
                  >
                    <StarIcon filled={n <= shownStars} width={30} height={30} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="page-message"><Link to="/login">Sign in</Link> to like, rate and comment.</p>
            )}
          </section>
        )}

        <section className="video-page-comments" aria-labelledby="comments-heading">
          <h2 id="comments-heading">Comments · {comments.length}</h2>
          {moodText && <p className="video-page-mood">How viewers feel: {moodText}</p>}
          {user && (
            <form onSubmit={handleComment} className="video-page-comment-form">
              <label className="visually-hidden" htmlFor="comment-text">Add a comment</label>
              <textarea
                id="comment-text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                maxLength={500}
                rows={2}
                placeholder="Add a comment"
                required
              />
              <button type="submit" disabled={busy || !commentText.trim()}>
                {busy ? "Checking..." : "Post comment"}
              </button>
            </form>
          )}
          {comments.length === 0 ? (
            <p className="page-message">No comments yet. Start the conversation.</p>
          ) : (
            <ul className="video-page-comment-list">
              {comments.map((c) => (
                <li key={c.id}>
                  <span className="video-page-comment-avatar" aria-hidden="true">
                    {c.userName?.[0]?.toUpperCase() ?? "?"}
                  </span>
                  <div>
                    <div className="video-page-comment-head">
                      <strong>{c.userName}</strong>
                      {c.sentiment && (
                        <span className={`video-page-sentiment video-page-sentiment-${c.sentiment}`}>
                          {MOOD_LABELS[c.sentiment] ?? c.sentiment}
                        </span>
                      )}
                      <time dateTime={c.createdAt}>{formatDate(c.createdAt)}</time>
                    </div>
                    <p>{c.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </article>
  );
}
