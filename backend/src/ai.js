const config = require("./config");

const TIMEOUT_MS = 3000; // never let a slow AI service hang a request

if (!config.contentSafety.endpoint) console.warn("CONTENT_SAFETY_ENDPOINT not set: comments will NOT be safety-checked");
if (!config.language.endpoint) console.warn("LANGUAGE_ENDPOINT not set: comments will have no sentiment");

async function callAzure(endpoint, path, key, body) {
  const res = await fetch(new URL(path, endpoint), {
    method: "POST",
    headers: { "Content-Type": "application/json", "Ocp-Apim-Subscription-Key": key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Azure AI request failed (${res.status}): ${detail.slice(0, 200)}`);
  }
  return res.json();
}

// Content Safety: scores hate, sexual, violence and self-harm from 0 (safe) to 6 (high).
// Throws if the service can't be reached, so the caller can refuse the comment (fail closed).
async function checkSafety(text) {
  if (!config.contentSafety.endpoint) return { checked: false, blocked: false, worst: 0, categories: [] };

  const data = await callAzure(
    config.contentSafety.endpoint,
    "/contentsafety/text:analyze?api-version=2024-09-01",
    config.contentSafety.key,
    { text, outputType: "FourSeverityLevels" }
  );
  const categories = data.categoriesAnalysis.map((c) => ({ category: c.category, severity: c.severity }));
  const worst = Math.max(0, ...categories.map((c) => c.severity));
  return { checked: true, blocked: worst >= config.contentSafety.blockAtSeverity, worst, categories };
}

// Language: positive, neutral, negative or mixed. Never throws: a missing mood is not worth losing a comment over.
async function analyseSentiment(text) {
  if (!config.language.endpoint) return null;
  try {
    const data = await callAzure(
      config.language.endpoint,
      "/language/:analyze-text?api-version=2023-04-01",
      config.language.key,
      {
        kind: "SentimentAnalysis",
        analysisInput: { documents: [{ id: "1", language: "en", text }] },
        parameters: { opinionMining: false },
      }
    );
    const doc = data.results?.documents?.[0];
    return doc ? { label: doc.sentiment, scores: doc.confidenceScores } : null;
  } catch (err) {
    console.error(`Sentiment unavailable: ${err.message}`);
    return null;
  }
}

module.exports = { checkSafety, analyseSentiment };