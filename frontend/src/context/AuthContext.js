import { createContext, useContext } from "react";

// The shared sign-in state. AuthProvider fills it; any component reads it with useAuth().
export const AuthContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}