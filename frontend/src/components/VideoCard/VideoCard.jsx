import { Link } from "react-router";
import "./VideoCard.css";

const STATUS_LABELS = { uploading: "Uploading", processing: "Processing", ready: "Ready", failed: "Failed" };

export default function VideoCard({ video }) {
  return (
    <Link to={`/videos/${video.id}`} className="video-card">
      <div className="video-card-thumb">
        {video.thumbnailUrl && (
          <img className="video-card-image" src={video.thumbnailUrl} alt="" loading="lazy" />
        )}
        {video.status !== "ready" && (
          <span className="video-card-status">{STATUS_LABELS[video.status] ?? video.status}</span>
        )}
      </div>
      <div className="video-card-body">
        <h3 className="video-card-title">{video.title}</h3>
        <p className="video-card-meta">{video.creatorName} · {video.views} views</p>
      </div>
    </Link>
  );
}