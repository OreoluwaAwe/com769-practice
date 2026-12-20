import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import "./Upload.css";

export default function Upload() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!user) {
    return <p className="page-message"><Link to="/login">Sign in</Link> to post a video.</p>;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const video = await api("/videos", { method: "POST", body: { title, description }, token });
      navigate(`/videos/${video.id}`);
    } catch (err) {
      if (err.status === 401) {
        logout();
        setError("Your session has ended. Sign in again to post.");
      } else {
        setError(err.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="upload-form" onSubmit={handleSubmit}>
      <h1>Post a video</h1>
      <label>
        Title
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required />
      </label>
      <label>
        Description
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} rows={4} />
      </label>
      <p className="upload-form-note">Choosing a video file comes in round 6, when uploads go straight to Azure storage.</p>
      {error && <p className="error-message">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Posting..." : "Post video"}</button>
    </form>
  );
}