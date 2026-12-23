import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../api/client";
import { recordView } from "../../api/views";
import { useAuth } from "../../context/AuthContext";
import { formatCount } from "../../constants";
import { CommentIcon, HeartIcon, InfoIcon, PlayIcon, SoundIcon } from "../../components/Icons";
import "./Watch.css";

const PAGE_SIZE = 5;

function feedUrl(cursor) {
  const query = new URLSearchParams({ limit: PAGE_SIZE });
  if (cursor) query.set("cursor", cursor);
  return `/videos?${query}`;
}

// One full-height video in the feed. It plays while it fills most of the screen.
function Slide({ video, active, muted, liked, isLast, onVisible, onLike, onToggleMute, onReachEnd }) {
  const sectionRef = useRef(null);
  const videoRef = useRef(null);
  const [paused, setPaused] = useState(false);

  // Tell the feed when this slide is mostly on screen
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          onVisible(video.id);
          if (isLast) onReachEnd();
        }
      },
      { threshold: 0.6 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [video.id, isLast, onVisible, onReachEnd]);

  // Play the active slide, pause the rest
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (active) {
      el.play().catch(() => {}); // a browser may refuse autoplay; the play button still works
    } else {
      el.pause();
      el.currentTime = 0;
    }
  }, [active]);

  function togglePlay() {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  }

  return (
    <section ref={sectionRef} className="slide" aria-label={video.title}>
      <div className="slide-frame">
        {video.playbackUrl ? (
          <video
            ref={videoRef}
            className="slide-video"
            src={video.playbackUrl}
            poster={video.thumbnailUrl ?? undefined}
            muted={muted}
            loop
            playsInline
            preload={active ? "auto" : "metadata"}
            onClick={togglePlay}
            onDoubleClick={() => !liked && onLike(video)}
            onPlay={() => {
              setPaused(false);
              recordView(video.id);
            }}
            onPause={() => setPaused(true)}
          />
        ) : (
          <div className="slide-missing">
            {video.thumbnailUrl && <img src={video.thumbnailUrl} alt="" />}
            <span>This sample has no video file.</span>
          </div>
        )}

        {paused && active && (
          <button type="button" className="slide-play" onClick={togglePlay} aria-label="Play">
            <PlayIcon width={44} height={44} />
          </button>
        )}

        <div className="slide-caption">
          <p className="slide-creator">@{video.creatorName}</p>
          <h2 className="slide-title">{video.title}</h2>
          {video.description && <p className="slide-description">{video.description}</p>}
          <p className="slide-chips">
            {video.genre && <span className="chip">{video.genre}</span>}
            {video.ageRating && <span className="chip chip-age">{video.ageRating}</span>}
          </p>
        </div>

        <div className="slide-rail">
          <button
            type="button"
            className={liked ? "slide-action slide-action-liked" : "slide-action"}
            onClick={() => onLike(video)}
            aria-pressed={liked}
            aria-label={liked ? "Unlike" : "Like"}
          >
            <HeartIcon filled={liked} width={30} height={30} />
            <span>{formatCount(video.likeCount)}</span>
          </button>
          <Link to={`/videos/${video.id}`} className="slide-action" aria-label="Comments">
            <CommentIcon width={30} height={30} />
            <span>{formatCount(video.commentCount)}</span>
          </Link>
          <Link to={`/videos/${video.id}`} className="slide-action" aria-label="Details and rating">
            <InfoIcon width={30} height={30} />
            <span>Details</span>
          </Link>
          <button
            type="button"
            className="slide-action"
            onClick={onToggleMute}
            aria-label={muted ? "Turn sound on" : "Turn sound off"}
          >
            <SoundIcon muted={muted} width={30} height={30} />
            <span>{muted ? "Muted" : "Sound"}</span>
          </button>
        </div>
      </div>
    </section>
  );
}

export default function Watch() {
  const { token, logout } = useAuth();
  const navigate = useNavigate();
  const [videos, setVideos] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [activeId, setActiveId] = useState(null);
  const [liked, setLiked] = useState({}); // videoId -> true
  const [muted, setMuted] = useState(true); // browsers only autoplay muted video
  const loadingMore = useRef(false);

  // Find out which of these videos the signed-in user has already liked
  const loadLikes = useCallback(
    (items) => {
      if (!token || items.length === 0) return Promise.resolve();
      return api(`/videos/liked?ids=${items.map((v) => v.id).join(",")}`, { token }).then((result) => {
        setLiked((prev) => {
          const next = { ...prev };
          for (const id of result.liked) next[id] = true;
          return next;
        });
      });
    },
    [token]
  );

  // First page
  useEffect(() => {
    let cancelled = false;
    api(feedUrl(null))
      .then((page) => {
        if (cancelled) return;
        setVideos(page.items);
        setCursor(page.nextCursor);
        setLoaded(true);
        return loadLikes(page.items);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message);
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadLikes]);

  // Next page: asked for when the last slide comes into view
  const loadMore = useCallback(() => {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    api(feedUrl(cursor))
      .then((page) => {
        setVideos((prev) => {
          const seen = new Set(prev.map((v) => v.id));
          return [...prev, ...page.items.filter((v) => !seen.has(v.id))];
        });
        setCursor(page.nextCursor);
        return loadLikes(page.items);
      })
      .catch((err) => setError(err.message))
      .finally(() => {
        loadingMore.current = false;
      });
  }, [cursor, loadLikes]);

  const toggleMute = useCallback(() => setMuted((m) => !m), []);

  async function toggleLike(video) {
    if (!token) {
      navigate("/login", { state: { from: "/watch" } });
      return;
    }
    const wasLiked = Boolean(liked[video.id]);
    const setCount = (count) =>
      setVideos((prev) => prev.map((v) => (v.id === video.id ? { ...v, likeCount: Math.max(0, count) } : v)));

    // Update the screen straight away, then confirm with the server
    setLiked((prev) => ({ ...prev, [video.id]: !wasLiked }));
    setCount((video.likeCount ?? 0) + (wasLiked ? -1 : 1));
    try {
      const result = await api(`/videos/${video.id}/like`, { method: wasLiked ? "DELETE" : "PUT", token });
      setLiked((prev) => ({ ...prev, [video.id]: result.liked }));
      setCount(result.likeCount);
    } catch (err) {
      setLiked((prev) => ({ ...prev, [video.id]: wasLiked }));
      setCount(video.likeCount ?? 0);
      if (err.status === 401) {
        logout();
        navigate("/login", { state: { from: "/watch" } });
      } else {
        setError(err.message);
      }
    }
  }

  if (!loaded) {
    return (
      <div className="watch">
        <div className="slide">
          <div className="slide-frame skeleton" aria-label="Loading videos" />
        </div>
      </div>
    );
  }

  if (videos.length === 0) {
    return (
      <div className="watch-empty">
        <div className="empty-state">
          <h2>{error ? "The feed couldn't load" : "No videos yet"}</h2>
          <p>{error || "Be the first to post one."}</p>
          {error ? (
            <button type="button" onClick={() => window.location.reload()}>Try again</button>
          ) : (
            <Link to="/upload" className="btn">Post a video</Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="watch">
      {error && <p className="watch-error" role="alert">{error}</p>}
      {videos.map((video, i) => (
        <Slide
          key={video.id}
          video={video}
          active={activeId === video.id}
          muted={muted}
          liked={Boolean(liked[video.id])}
          isLast={i === videos.length - 1}
          onVisible={setActiveId}
          onLike={toggleLike}
          onToggleMute={toggleMute}
          onReachEnd={loadMore}
        />
      ))}
      {!cursor && (
        <section className="slide slide-end">
          <div className="empty-state">
            <h2>You're all caught up</h2>
            <p>That's every video for now.</p>
            <Link to="/explore" className="btn btn-ghost">Explore by genre</Link>
          </div>
        </section>
      )}
    </div>
  );
}
