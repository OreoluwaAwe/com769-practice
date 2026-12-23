import { Link, NavLink, useNavigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
import NotificationBell from "../NotificationBell/NotificationBell";
import { PlusIcon } from "../Icons";
import "./NavBar.css";

export default function NavBar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleSignOut() {
    logout();
    navigate("/");
  }

  return (
    <header className="navbar">
      <Link to={user ? "/watch" : "/"} className="navbar-brand" aria-label="Scalable Video home">
        <span className="navbar-logo" aria-hidden="true" />
        <span>Scalable Video</span>
      </Link>

      <nav className="navbar-links" aria-label="Main">
        <NavLink to="/watch">Watch</NavLink>
        <NavLink to="/explore">Explore</NavLink>
      </nav>

      <div className="navbar-actions">
        {user ? (
          <>
            <Link to="/upload" className="btn navbar-post">
              <PlusIcon width={18} height={18} />
              <span>Post</span>
            </Link>
            <NotificationBell />
            <NavLink to="/me" className="navbar-avatar" title="My videos">
              <span aria-hidden="true">{user.displayName?.[0]?.toUpperCase() ?? "?"}</span>
              <span className="visually-hidden">My videos</span>
            </NavLink>
            <button type="button" className="btn-ghost navbar-signout" onClick={handleSignOut}>
              Sign out
            </button>
          </>
        ) : (
          <>
            <NavLink to="/login" className="navbar-signin">Sign in</NavLink>
            <Link to="/register" className="btn">Create account</Link>
          </>
        )}
      </div>
    </header>
  );
}
