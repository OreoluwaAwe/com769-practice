import { Link } from "react-router";
import { formatCount } from "../../constants";
import { EyeIcon, HeartIcon } from "../Icons";
import "./VideoCard.css";

const STATUS_LABELS = { uploading: "Uploading", processing: "Processing", ready: "Ready", failed: "Failed" };

export default function VideoCard({ video }) {
  return (
    <Link to={`/videos/${video.id}`} className="video-card">
      {video.thumbnailUrl && <img className="video-card-image" src={video.thumbnailUrl} alt="" loading="lazy" />}

      <div className="video-card-top">
        {video.ageRating && <span className="chip chip-age">{video.ageRating}</span>}
        {video.status !== "ready" && (
          <span className={`chip video-card-status video-card-status-${video.status}`}>
            {STATUS_LABELS[video.status] ?? video.status}
          </span>
        )}
      </div>

      <div className="video-card-body">
        <h3 className="video-card-title">{video.title}</h3>
        <p className="video-card-meta">
          {video.creatorName}
          {video.genre && <> · {video.genre}</>}
        </p>
        <p className="video-card-stats">
          <span><EyeIcon width={15} height={15} /> {formatCount(video.views)}</span>
          <span><HeartIcon width={15} height={15} /> {formatCount(video.likeCount)}</span>
        </p>
      </div>
    </Link>
  );
}

// A grey placeholder in the same shape, shown while videos load
export function VideoCardSkeleton() {
  return <div className="video-card-skeleton skeleton" aria-hidden="true" />;
}
