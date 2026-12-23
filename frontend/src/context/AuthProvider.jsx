import { useCallback, useMemo, useState } from "react";
import { api } from "../api/client";
import { AuthContext } from "./AuthContext";

const STORAGE_KEY = "auth";

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(loadSaved);

  const login = useCallback(async (email, password) => {
    const data = await api("/auth/login", { method: "POST", body: { email, password } });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    setAuth(data);
    return data.user;
  }, []);

  const register = useCallback(
    async (fields) => {
      await api("/auth/register", { method: "POST", body: fields });
      return login(fields.email, fields.password);
    },
    [login]
  );

  // Stays the same function between renders, so pages can safely list it in their effects
  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setAuth(null);
  }, []);

  const value = useMemo(
    () => ({ user: auth?.user ?? null, token: auth?.token ?? null, login, register, logout }),
    [auth, login, register, logout]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
