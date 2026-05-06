const BACKEND_BASE = 'http://127.0.0.1:8000';
const CACHE_TTL_MS = 30 * 60 * 1000;

const observationCache = new Map();
const scoreCache = new Map();

function now() {
  return Date.now();
}

function isExpired(entry) {
  return !entry || entry.expiresAt <= now();
}

function setCache(map, key, value, ttl = CACHE_TTL_MS) {
  map.set(key, {
    value,
    expiresAt: now() + ttl
  });
}

function getCache(map, key) {
  const entry = map.get(key);
  if (!entry || isExpired(entry)) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

async function fetchWithTimeout(url, options = {}, timeout = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    return response;
  } finally {
    clearTimeout(timer);
  }
}

async function retryFetch(fetchFn, attempts = 2) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fetchFn();
    } catch (error) {
      lastError = error;
      if (attempt === attempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
  throw lastError;
}

async function sendObservation(payload) {
  const key = payload.job_id;
  if (!key) {
    return { success: false, error: 'missing_job_id' };
  }

  if (getCache(observationCache, key)) {
    console.debug('CredLens observe skipped (cached)', key);
    return { success: true, alreadyObserved: true };
  }

  setCache(observationCache, key, true);

  const url = `${BACKEND_BASE}/observe`;
  const body = JSON.stringify(payload);
  console.debug('CredLens sending observe', { key, url, payload });

  try {
    await retryFetch(() => fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    }, 6000), 2);
    return { success: true };
  } catch (error) {
    console.warn('CredLens observe failed', error);
    return { success: false, error: String(error) };
  }
}

async function fetchScore(jobId) {
  if (!jobId) {
    return { success: false, error: 'missing_job_id' };
  }

  const cached = getCache(scoreCache, jobId);
  if (cached) {
    return { success: true, score: cached }; 
  }

  const url = `${BACKEND_BASE}/score?job_id=${encodeURIComponent(jobId)}`;
  try {
    const response = await retryFetch(() => fetchWithTimeout(url, { method: 'GET' }, 5000), 2);
    if (!response.ok) {
      throw new Error(`backend ${response.status}`);
    }
    const data = await response.json();
    setCache(scoreCache, jobId, data);
    return { success: true, score: data };
  } catch (error) {
    console.warn('CredLens score fetch failed', error);
    return { success: false, error: String(error) };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) {
    return false;
  }

  if (message.type === 'observe') {
    sendObservation(message.payload).then(sendResponse).catch((error) => sendResponse({ success: false, error: String(error) }));
    return true;
  }

  if (message.type === 'getScore') {
    fetchScore(message.payload.job_id).then(sendResponse).catch((error) => sendResponse({ success: false, error: String(error) }));
    return true;
  }

  return false;
});
