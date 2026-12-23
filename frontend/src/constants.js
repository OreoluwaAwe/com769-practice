// Must match the lists in backend/src/routes/videos.js
export const GENRES = [
  "Comedy", "Music", "Dance", "Sports", "Gaming", "Food", "Travel",
  "Education", "News", "Documentary", "Entertainment", "Other",
];

// UK-style film classifications
export const AGE_RATINGS = [
  { value: "U", label: "U · suitable for everyone" },
  { value: "PG", label: "PG · parental guidance" },
  { value: "12", label: "12 · ages 12 and over" },
  { value: "15", label: "15 · ages 15 and over" },
  { value: "18", label: "18 · adults only" },
];

export function formatCount(n) {
  const value = n ?? 0;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(value);
}

export function formatDate(iso) {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
}
