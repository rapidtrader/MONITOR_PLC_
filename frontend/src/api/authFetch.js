const BACKEND_HINT =
  'API backend not reachable. Run backend npm run dev (port 9002). If UI uses 127.0.0.1:9002, switch frontend .env to localhost:9002 (Cursor may block 127.0.0.1:9002).';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Retry short backend restarts (nodemon) during local dev. */
export async function authFetch(url, options = {}, { retries = 3 } = {}) {
  let lastResponse;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      lastResponse = await fetch(url, options);
    } catch {
      if (attempt === retries) throw new Error(BACKEND_HINT);
      await sleep(400 * (attempt + 1));
      continue;
    }
    if (
      attempt < retries &&
      (lastResponse.status === 502 || lastResponse.status === 503 || lastResponse.status === 504)
    ) {
      await sleep(400 * (attempt + 1));
      continue;
    }
    return lastResponse;
  }
  return lastResponse;
}

export function authHttpError(response, data = {}) {
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    return BACKEND_HINT;
  }
  return data.message || `Request failed (${response.status})`;
}