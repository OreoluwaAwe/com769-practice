import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
import "../Login/AuthForm.css";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [fields, setFields] = useState({ displayName: "", email: "", password: "", role: "consumer" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function update(event) {
    setFields({ ...fields, [event.target.name]: event.target.value });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const user = await register(fields);
      navigate(user.role === "creator" ? "/upload" : "/");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <h1>Create account</h1>
      <label>
        Display name
        <input name="displayName" value={fields.displayName} onChange={update} required />
      </label>
      <label>
        Email
        <input name="email" type="email" value={fields.email} onChange={update} required autoComplete="email" />
      </label>
      <label>
        Password
        <input name="password" type="password" value={fields.password} onChange={update} required minLength={8} autoComplete="new-password" />
      </label>
      <label>
        I want to
        <select name="role" value={fields.role} onChange={update}>
          <option value="consumer">Watch, comment and rate videos</option>
          <option value="creator">Upload my own videos</option>
        </select>
      </label>
      {error && <p className="error-message">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Creating account..." : "Create account"}</button>
      <p className="auth-form-switch">Already have an account? <Link to="/login">Sign in</Link></p>
    </form>
  );
}