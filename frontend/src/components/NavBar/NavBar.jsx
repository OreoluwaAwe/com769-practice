import { Link, NavLink, useNavigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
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
      <Link to="/" className="navbar-brand">Scalable Video</Link>
      <nav className="navbar-links">
        <NavLink to="/">Feed</NavLink>
        {user?.role === "creator" && <NavLink to="/upload">Upload</NavLink>}
        {user ? (
          <>
            <span className="navbar-user">{user.displayName}</span>
            <button type="button" onClick={handleSignOut}>Sign out</button>
          </>
        ) : (
          <>
            <NavLink to="/login">Sign in</NavLink>
            <NavLink to="/register">Create account</NavLink>
          </>
        )}
      </nav>
    </header>
  );
}