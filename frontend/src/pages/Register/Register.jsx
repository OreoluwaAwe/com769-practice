import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
import "../Login/AuthForm.css";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [fields, setFields] = useState({ displayName: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const from = location.state?.from || "/watch";

  function update(event) {
    setFields({ ...fields, [event.target.name]: event.target.value });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await register(fields);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-form" onSubmit={handleSubmit}>
        <h1>Create your account</h1>
        <p className="auth-form-lead">Everyone can watch and post. It takes a few seconds.</p>
        <label>
          Display name
          <input name="displayName" value={fields.displayName} onChange={update} required maxLength={50} />
        </label>
        <label>
          Email
          <input name="email" type="email" value={fields.email} onChange={update} required autoComplete="email" />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            value={fields.password}
            onChange={update}
            required
            minLength={8}
            autoComplete="new-password"
          />
          <span className="auth-form-hint">At least 8 characters</span>
        </label>
        {error && <p className="error-message" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? "Creating account..." : "Create account"}</button>
        <p className="auth-form-switch">
          Already have an account? <Link to="/login" state={{ from }}>Sign in</Link>
        </p>
      </form>
    </div>
  );
}
