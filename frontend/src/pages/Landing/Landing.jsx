import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { api } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { HeartIcon, CommentIcon, StarIcon } from "../../components/Icons";
import "./Landing.css";

const STEPS = [
  { title: "Post a clip", text: "Pick a video from your phone or computer. It uploads straight to cloud storage." },
  { title: "We get it ready", text: "It's converted to play smoothly on every device, with a thumbnail, in seconds." },
  { title: "Everyone watches", text: "It appears in the feed. People like, rate and comment, and you're notified." },
];

export default function Landing() {
  const { user } = useAuth();
  const [preview, setPreview] = useState([]);

  // The latest three videos fill the phone on the right
  useEffect(() => {
    let cancelled = false;
    api("/videos?limit=3")
      .then((page) => {
        if (!cancelled) setPreview(page.items);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (user) return <Navigate to="/watch" replace />;

  const [front, ...back] = preview;

  return (
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-copy">
          <h1 className="landing-title">
            Short videos,
            <br />
            ready in seconds.
          </h1>
          <p className="landing-lead">
            Post a clip and it's converted, checked and in front of viewers almost straight away. Scroll the feed,
            like what you love, and see who's watching yours.
          </p>
          <div className="landing-actions">
            <Link to="/watch" className="btn landing-cta">Start watching</Link>
            <Link to="/register" className="btn btn-ghost">Create an account</Link>
          </div>
          <p className="landing-note">No account needed to watch.</p>
        </div>

        <div className="landing-phone-wrap" aria-hidden="true">
          {back.map((video, i) => (
            <div key={video.id} className={`landing-card landing-card-${i + 1}`}>
              {video.thumbnailUrl && <img src={video.thumbnailUrl} alt="" />}
            </div>
          ))}
          <div className="landing-phone">
            {front?.thumbnailUrl && <img className="landing-phone-image" src={front.thumbnailUrl} alt="" />}
            <div className="landing-phone-rail">
              <span><HeartIcon filled width={26} height={26} /></span>
              <span><CommentIcon width={26} height={26} /></span>
              <span><StarIcon width={26} height={26} /></span>
            </div>
            <div className="landing-phone-caption">
              <strong>@{front?.creatorName ?? "you"}</strong>
              <span>{front?.title ?? "Your first video could be here"}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="landing-steps" aria-labelledby="how-it-works">
        <h2 id="how-it-works">How it works</h2>
        <ol>
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <span className="landing-step-number">{i + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="landing-band">
        <p>Every comment is checked for harmful content before anyone sees it.</p>
        <Link to="/explore" className="btn btn-ghost">Browse by genre</Link>
      </section>
    </div>
  );
}
