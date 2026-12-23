import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { BellIcon } from "../Icons";
import "./NotificationBell.css";

const CHECK_EVERY_MS = 30000;

function describe(n) {
  const title = `"${n.videoTitle}"`;
  switch (n.type) {
    case "like":
      return <><strong>{n.actorName}</strong> liked {title}</>;
    case "comment":
      return <><strong>{n.actorName}</strong> commented on {title}: “{n.text}”</>;
    case "rating":
      return <><strong>{n.actorName}</strong> rated {title} {n.stars}★</>;
    case "ready":
      return <>{title} is ready to watch</>;
    case "failed":
      return <>{title} couldn't be converted. Try posting it again.</>;
    default:
      return <>Update on {title}</>;
  }
}

function when(iso) {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export default function NotificationBell() {
  const { token, logout } = useAuth();
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);

  // Check for new notifications every 30 seconds, but only while this tab is visible
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    function check() {
      if (document.visibilityState !== "visible") return;
      api("/notifications", { token })
        .then((result) => {
          if (!cancelled) setData(result);
        })
        .catch((err) => {
          if (err.status === 401) logout();
        });
    }
    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [token, logout]);

  // Close the panel when clicking outside it or pressing Escape
  useEffect(() => {
    if (!open) return;
    function onPointer(event) {
      if (panelRef.current && !panelRef.current.contains(event.target)) setOpen(false);
    }
    function onKey(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    const opening = !open;
    setOpen(opening);
    if (opening && data.unread > 0) {
      setData((prev) => ({ ...prev, unread: 0 }));
      api("/notifications/read", { method: "POST", token }).catch(() => {});
    }
  }

  return (
    <div className="bell" ref={panelRef}>
      <button
        type="button"
        className="bell-button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={data.unread ? `Notifications, ${data.unread} new` : "Notifications"}
      >
        <BellIcon width={22} height={22} />
        {data.unread > 0 && <span className="bell-count">{data.unread > 9 ? "9+" : data.unread}</span>}
      </button>

      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <h2 className="bell-title">Notifications</h2>
          {data.items.length === 0 ? (
            <p className="bell-empty">Nothing yet. When people like, rate or comment on your videos, you'll see it here.</p>
          ) : (
            <ul className="bell-list">
              {data.items.map((n) => (
                <li key={n.id} className={n.read ? "" : "bell-item-new"}>
                  <Link to={`/videos/${n.videoId}`} onClick={() => setOpen(false)}>
                    <span className={`bell-dot bell-dot-${n.type}`} aria-hidden="true" />
                    <span className="bell-text">
                      <span>{describe(n)}</span>
                      <time dateTime={n.createdAt}>{when(n.createdAt)}</time>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
