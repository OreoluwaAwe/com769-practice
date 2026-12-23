import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../api/client";
import { uploadToStorage } from "../../api/upload";
import { useAuth } from "../../context/AuthContext";
import { AGE_RATINGS, GENRES } from "../../constants";
import { PlusIcon } from "../../components/Icons";
import "./Upload.css";

const ACCEPTED = "video/mp4,video/quicktime,video/webm";
const ACCEPTED_TYPES = ACCEPTED.split(",");
const MAX_MB = 100;
const EMPTY = { title: "", description: "", publisher: "", producer: "", genre: "", ageRating: "" };

function formatSize(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Upload() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [fields, setFields] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [stage, setStage] = useState("idle"); // idle | preparing | uploading | finishing
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  // A local preview of the chosen file, so you can check it before posting
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);

  if (!user) {
    return (
      <div className="empty-state upload-signin">
        <h2>Sign in to post a video</h2>
        <p>Anyone can watch, but you need an account to post.</p>
        <Link to="/login" className="btn">Sign in</Link>
      </div>
    );
  }

  function update(event) {
    setFields({ ...fields, [event.target.name]: event.target.value });
  }

  function choose(chosen) {
    setError("");
    if (!chosen) return;
    if (!ACCEPTED_TYPES.includes(chosen.type)) {
      setError("Choose an MP4, MOV or WebM video.");
      return;
    }
    if (chosen.size > MAX_MB * 1024 * 1024) {
      setError(`That file is ${formatSize(chosen.size)}. Videos must be ${MAX_MB} MB or smaller.`);
      return;
    }
    setFile(chosen);
    if (!fields.title) {
      setFields((prev) => ({ ...prev, title: chosen.name.replace(/\.[^.]+$/, "").slice(0, 100) }));
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (!busy) choose(event.dataTransfer.files?.[0]);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!file) {
      setError("Choose a video file first.");
      return;
    }
    setError("");
    setProgress(0);
    try {
      setStage("preparing");
      const { video, uploadUrl } = await api("/videos", {
        method: "POST",
        body: { ...fields, contentType: file.type, size: file.size },
        token,
      });

      setStage("uploading");
      await uploadToStorage(uploadUrl, file, setProgress);

      setStage("finishing");
      await api(`/videos/${video.id}/complete`, { method: "POST", token });

      navigate(`/videos/${video.id}`);
    } catch (err) {
      setStage("idle");
      if (err.status === 401) {
        logout();
        setError("Your session has ended. Sign in again to post.");
      } else {
        setError(err.message);
      }
    }
  }

  const busy = stage !== "idle";
  const buttonLabel = {
    idle: "Post video",
    preparing: "Preparing...",
    uploading: `Uploading ${progress}%`,
    finishing: "Finishing...",
  }[stage];

  return (
    <form className="upload" onSubmit={handleSubmit}>
      <div className="upload-media">
        {previewUrl ? (
          <div className="upload-preview">
            <video src={previewUrl} controls muted playsInline />
            <p className="upload-file">
              {file.name} · {formatSize(file.size)}
              {!busy && (
                <button type="button" className="btn-ghost upload-change" onClick={() => setFile(null)}>
                  Change
                </button>
              )}
            </p>
          </div>
        ) : (
          <label
            className={dragging ? "upload-drop upload-drop-over" : "upload-drop"}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <span className="upload-drop-icon"><PlusIcon width={32} height={32} /></span>
            <strong>Drop a video here or choose a file</strong>
            <span>MP4, MOV or WebM, up to {MAX_MB} MB. Portrait (9:16) looks best.</span>
            <input
              className="visually-hidden"
              type="file"
              accept={ACCEPTED}
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
              disabled={busy}
            />
          </label>
        )}

        {stage === "uploading" && (
          <div className="upload-progress">
            <progress value={progress} max={100} aria-label="Upload progress" />
            <span>{progress}% uploaded straight to cloud storage</span>
          </div>
        )}
      </div>

      <div className="upload-details">
        <h1>Post a video</h1>

        <label>
          Title
          <input name="title" value={fields.title} onChange={update} maxLength={100} required disabled={busy} />
        </label>

        <label>
          Description
          <textarea
            name="description"
            value={fields.description}
            onChange={update}
            maxLength={1000}
            rows={3}
            placeholder="What's it about?"
            disabled={busy}
          />
        </label>

        <div className="upload-row">
          <label>
            Genre
            <select name="genre" value={fields.genre} onChange={update} required disabled={busy}>
              <option value="" disabled>Choose a genre</option>
              {GENRES.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <label>
            Age rating
            <select name="ageRating" value={fields.ageRating} onChange={update} required disabled={busy}>
              <option value="" disabled>Choose an age rating</option>
              {AGE_RATINGS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </label>
        </div>

        <div className="upload-row">
          <label>
            Publisher
            <input
              name="publisher"
              value={fields.publisher}
              onChange={update}
              maxLength={100}
              placeholder={user.displayName}
              disabled={busy}
            />
          </label>
          <label>
            Producer
            <input
              name="producer"
              value={fields.producer}
              onChange={update}
              maxLength={100}
              placeholder={user.displayName}
              disabled={busy}
            />
          </label>
        </div>
        <p className="upload-hint">Leave publisher or producer empty to use your name.</p>

        {error && <p className="error-message" role="alert">{error}</p>}
        <button type="submit" className="upload-submit" disabled={busy}>{buttonLabel}</button>
      </div>
    </form>
  );
}
