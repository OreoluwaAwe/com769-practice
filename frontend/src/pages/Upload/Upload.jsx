import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../api/client";
import { uploadToStorage } from "../../api/upload";
import { useAuth } from "../../context/AuthContext";
import "./Upload.css";

const ACCEPTED = "video/mp4,video/quicktime,video/webm";
const MAX_MB = 100;

function formatSize(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Upload() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState(null);
  const [stage, setStage] = useState("idle"); // idle | preparing | uploading | finishing
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  if (!user) {
    return <p className="page-message"><Link to="/login">Sign in</Link> to post a video.</p>;
  }

  function handleFile(event) {
    const chosen = event.target.files?.[0] ?? null;
    setError("");
    if (chosen && chosen.size > MAX_MB * 1024 * 1024) {
      setError(`That file is ${formatSize(chosen.size)}. Videos must be ${MAX_MB} MB or smaller.`);
      setFile(null);
      return;
    }
    setFile(chosen);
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
        body: { title, description, contentType: file.type, size: file.size },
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
    <form className="upload-form" onSubmit={handleSubmit}>
      <h1>Post a video</h1>
      <label>
        Video file
        <input type="file" accept={ACCEPTED} onChange={handleFile} disabled={busy} required />
      </label>
      {file && <p className="upload-form-note">{file.name} · {formatSize(file.size)}</p>}
      <label>
        Title
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required disabled={busy} />
      </label>
      <label>
        Description
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} rows={4} disabled={busy} />
      </label>
      <p className="upload-form-note">MP4, MOV or WebM, up to {MAX_MB} MB.</p>
      {stage === "uploading" && (
        <progress className="upload-form-progress" value={progress} max={100} aria-label="Upload progress" />
      )}
      {error && <p className="error-message">{error}</p>}
      <button type="submit" disabled={busy}>{buttonLabel}</button>
    </form>
  );
}