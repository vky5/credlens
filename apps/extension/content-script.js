const CredLensSelectors = {
  root: '.jobs-unified-top-card, .jobs-search__job-details, .jobs-search-two-pane__main-content, .jobs-search__job-details--callback, .jobs-details-top-card, .jobs-details-top-card__layout',
  title: '.top-card-layout__title, .jobs-unified-top-card__job-title, .jobs-search__job-title, .jobs-details-top-card__job-title, .jobs-details-top-card__headline, h1',
  company: '.topcard__org-name-link, .top-card-layout__company-url, .jobs-unified-top-card__company-name a, .jobs-details-top-card__company-url, .jobs-details-top-card__company-name, .jobs-unified-top-card__company-name, a[href*="/company/"]',
  postedDate: 'time, .posted-time-ago__text, .jobs-unified-top-card__job-posted-date, .jobs-details-top-card__bullet, .jobs-search__job-details__subtitle, .jobs-search__job-details__company-summary',
  description: '.description__text, .show-more-less-html__markup, .jobs-description-content__text, .jobs-search__job-details__content, .jobs-description__content, .jobs-unified-description__text, .description__job-description',
  criteriaItems: '.job-criteria__list-item, .description__job-criteria-item, .jobs-unified-top-card__job-insight, .jobs-details-top-card__bullets li'
};

const TASK_IDS = {
  pageWatcher: 'credlens-job-page-watcher',
  badgeRoot: 'credlens-badge-root',
  styleTag: 'credlens-badge-style'
};

const DEBUG = true;

const BACKEND_MESSAGE_TYPES = {
  observe: 'observe',
  getScore: 'getScore'
};

function safeQuery(selector, root = document) {
  try {
    return root.querySelector(selector);
  } catch (error) {
    return null;
  }
}

function queryText(selector, root = document) {
  const node = safeQuery(selector, root);
  if (!node) return null;
  return node.textContent.trim();
}

function queryAllText(selector, root = document) {
  try {
    return Array.from(root.querySelectorAll(selector)).map((node) => node.textContent.trim()).filter(Boolean);
  } catch (error) {
    return [];
  }
}

function normalizeText(value) {
  return value ? value.replace(/\s+/g, ' ').trim() : null;
}

function parseJobIdFromDom() {
  const idSelectors = [
    'data-entity-urn',
    'data-job-id',
    'data-test-job-id',
    'data-urn'
  ];

  for (const attrName of idSelectors) {
    const element = safeQuery(`[${attrName}]`);
    if (element) {
      const attr = element.getAttribute(attrName);
      if (attr) {
        const match = String(attr).match(/urn:li:jobPosting:(\d+)/) || String(attr).match(/(\d+)/);
        if (match) {
          return match[1];
        }
      }
    }
  }

  const anchors = Array.from(document.querySelectorAll('a[href*="/jobs/view/"]'));
  for (const anchor of anchors) {
    const link = anchor.href;
    const match = link.match(/\/jobs\/view\/(\d+)/);
    if (match) {
      return match[1];
    }
  }

  return null;
}

function parseJobIdFromScripts() {
  for (const script of document.scripts) {
    const text = script.textContent;
    if (!text) {
      continue;
    }

    let match = text.match(/urn:li:jobPosting:(\d+)/);
    if (match) {
      return match[1];
    }

    match = text.match(/currentJobId["']?\s*[:=]\s*["'](\d+)["']/);
    if (match) {
      return match[1];
    }

    match = text.match(/jobId["']?\s*[:=]\s*["'](\d+)["']/);
    if (match) {
      return match[1];
    }

    match = text.match(/\/jobs\/view\/(\d+)/);
    if (match) {
      return match[1];
    }
  }

  return null;
}

function parseJobId(url) {
  try {
    const parsed = new URL(url, window.location.origin);
    const directMatch = parsed.pathname.match(/\/jobs\/view\/(\d+)/);
    if (directMatch) {
      return directMatch[1];
    }

    const domMatch = parseJobIdFromDom();
    if (domMatch) {
      if (DEBUG) {
        console.debug('CredLens parseJobId domMatch', domMatch);
      }
      return domMatch;
    }

    const scriptMatch = parseJobIdFromScripts();
    if (scriptMatch) {
      if (DEBUG) {
        console.debug('CredLens parseJobId scriptMatch', scriptMatch);
      }
      return scriptMatch;
    }

    const jobIdParam = parsed.searchParams.get('currentJobId') || parsed.searchParams.get('jobId');
    if (jobIdParam) {
      if (DEBUG) {
        console.debug('CredLens parseJobId fallback query param', jobIdParam);
      }
    }
    return jobIdParam || null;
  } catch (error) {
    return null;
  }
}

function extractEmploymentType(items) {
  const label = items.find((text) => /employment type/i.test(text));
  if (!label) {
    return null;
  }
  const match = label.split(/[:\u2013\-]/).pop();
  return match ? normalizeText(match) : null;
}

function extractLocation(items) {
  const locationLine = items.find((text) => /location/i.test(text));
  if (!locationLine) {
    return null;
  }
  const match = locationLine.split(/[:\u2013\-]/).pop();
  return match ? normalizeText(match) : null;
}

function findHeadingText(root = document) {
  const headings = Array.from(root.querySelectorAll('h1, h2, h3'));
  for (const heading of headings) {
    const text = normalizeText(heading.textContent);
    if (text && text.length > 3) {
      return text;
    }
  }
  return null;
}

function findCompanyText(root = document) {
  const selectors = [
    '[data-test-company-name]',
    '.jobs-unified-top-card__company-name',
    '.jobs-details-top-card__company-name',
    '.jobs-search__company-name',
    '.topcard__org-name-link',
    '.top-card-layout__company-url',
    'a[href*="/company/"]',
    '[class*="company"]',
    '[class*="employer"]',
    '[class*="org"]'
  ];

  for (const selector of selectors) {
    const node = safeQuery(selector, root);
    if (node) {
      const text = normalizeText(node.textContent);
      if (text && text.length > 1) {
        return text;
      }
    }
  }

  const titleNode = safeQuery('h1, h2, h3', root);
  if (titleNode) {
    const candidate = titleNode.parentElement?.querySelector('a[href*="/company/"]');
    if (candidate) {
      return normalizeText(candidate.textContent);
    }
  }

  const scriptSearch = findCompanyTextFromScripts();
  if (scriptSearch) {
    return scriptSearch;
  }

  const allText = normalizeText(root.textContent || '');
  const match = allText.match(/([A-Z][A-Za-z0-9&\-\s]+?)\s+(?:is hiring|is recruiting|seeks|at)\b/);
  if (match) {
    return normalizeText(match[1]);
  }

  return null;
}

function findCompanyTextFromScripts() {
  const regexes = [
    /"companyName"\s*:\s*"([^"]+)"/i,
    /"name"\s*:\s*"([^"]+)"\s*,\s*"company"/i,
    /"hiringOrganization"\s*:\s*\{[^\}]*"name"\s*:\s*"([^"]+)"/i,
    /"company"\s*:\s*\{[^\}]*"name"\s*:\s*"([^"]+)"/i
  ];

  for (const script of document.scripts) {
    const text = script.textContent;
    if (!text) {
      continue;
    }
    for (const regex of regexes) {
      const match = text.match(regex);
      if (match) {
        return normalizeText(match[1]);
      }
    }
  }
  return null;
}

function findPostedDateText(root = document) {
  const selectors = [
    '.posted-time-ago__text',
    '.jobs-unified-top-card__job-posted-date',
    '.jobs-search__job-details__subtitle',
    '.jobs-details-top-card__bullet',
    'time'
  ];

  for (const selector of selectors) {
    const node = safeQuery(selector, root);
    if (node) {
      const text = normalizeText(node.textContent);
      if (text && /ago|day|week|month|hour/.test(text.toLowerCase())) {
        return text;
      }
    }
  }

  const allText = normalizeText(root.textContent || '');
  const match = allText.match(/\b(\d+\s+(?:hours?|days?|weeks?|months?)\s+ago)\b/i);
  return match ? normalizeText(match[1]) : null;
}

function findLocationText(root = document) {
  const selectors = [
    '.jobs-search__company-location',
    '.jobs-unified-top-card__bullet',
    '.jobs-details-top-card__bullet',
    '[data-test-job-location]',
    '[class*="location"]'
  ];

  for (const selector of selectors) {
    const node = safeQuery(selector, root);
    if (node) {
      const text = normalizeText(node.textContent);
      if (text && text.length > 1 && !/ago|remote/i.test(text)) {
        return text;
      }
    }
  }

  const allText = normalizeText(root.textContent || '');
  const match = allText.match(/\b(Remote|Hybrid|On-site|Location:\s*[^\n]+)\b/i);
  return match ? normalizeText(match[0].replace(/Location:\s*/i, '')) : null;
}

function findEmploymentTypeText(root = document) {
  const selectors = [
    '.job-criteria__list-item',
    '.description__job-criteria-item',
    '.jobs-details-top-card__bullet',
    '.jobs-unified-top-card__bullet',
    '[class*="employment"]',
    '[class*="job-type"]'
  ];

  for (const selector of selectors) {
    const nodes = Array.from(root.querySelectorAll(selector));
    for (const node of nodes) {
      const text = normalizeText(node.textContent);
      if (text && /full[- ]time|part[- ]time|contract|internship|temporary/i.test(text)) {
        return text;
      }
    }
  }

  const allText = normalizeText(root.textContent || '');
  const match = allText.match(/\b(Full[- ]Time|Part[- ]Time|Contract|Internship|Temporary|Freelance|Remote)\b/i);
  return match ? normalizeText(match[1]) : null;
}

function findJobLink(root = document) {
  const anchor = root.querySelector('a[href*="/jobs/view/"]');
  if (anchor && anchor.href) {
    return anchor.href;
  }
  const canonical = document.querySelector('link[rel="canonical"]');
  return canonical?.href || null;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class LinkedInJobDetector {
  constructor(onJobDetected) {
    this.onJobDetected = onJobDetected;
    this.lastUrl = window.location.href;
    this.currentJobId = null;
    this.observer = null;
  }

  isJobUrl(url) {
    const normalized = String(url);
    return /linkedin\.com\/jobs\/(view\/|search\/)/.test(normalized);
  }

  isJobPage() {
    const jobId = parseJobId(window.location.href);
    if (!jobId) {
      return false;
    }
    const rootElement = safeQuery(CredLensSelectors.root);
    const titleExists = Boolean(safeQuery(CredLensSelectors.title));
    const companyExists = Boolean(safeQuery(CredLensSelectors.company));
    return Boolean(rootElement || titleExists || companyExists);
  }

  start() {
    if (DEBUG) {
      console.debug('CredLens starting detector', {
        url: window.location.href,
        isJobUrl: this.isJobUrl(window.location.href)
      });
    }
    this.handleRouteChange();
    this.attachDomObserver();
    this.wrapHistoryApi();
    window.addEventListener('popstate', () => this.handleRouteChange());
  }

  wrapHistoryApi() {
    const originalPush = history.pushState;
    const originalReplace = history.replaceState;
    history.pushState = (...args) => {
      const result = originalPush.apply(history, args);
      window.dispatchEvent(new Event('credlens-route-change'));
      return result;
    };
    history.replaceState = (...args) => {
      const result = originalReplace.apply(history, args);
      window.dispatchEvent(new Event('credlens-route-change'));
      return result;
    };
    window.addEventListener('credlens-route-change', () => this.handleRouteChange());
  }

  attachDomObserver() {
    if (this.observer) {
      return;
    }

    this.observer = new MutationObserver(() => {
      const newUrl = window.location.href;
      if (newUrl !== this.lastUrl) {
        this.lastUrl = newUrl;
        this.debounceRouteChange();
      }
    });

    this.observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  debounceRouteChange() {
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => this.handleRouteChange(), 250);
  }

  handleRouteChange() {
    try {
      const url = window.location.href;
      const jobId = parseJobId(url);
      const rootFound = Boolean(safeQuery(CredLensSelectors.root));
      if (DEBUG) {
        console.debug('CredLens route change', {
          url,
          jobId,
          isJobUrl: this.isJobUrl(url),
          rootFound,
          currentJobId: this.currentJobId
        });
      }

      if (!this.isJobPage() || !jobId) {
        this.currentJobId = null;
        CredLensBadge.clear();
        return;
      }

      if (jobId === this.currentJobId) {
        return;
      }
      this.currentJobId = jobId;
      this.onJobDetected(jobId);
    } catch (error) {
      console.warn('CredLens detector error', error);
    }
  }
}

class LinkedInJobExtractor {
  extract() {
    try {
      const jobUrl = window.location.href;
      const jobId = parseJobId(jobUrl);
      if (!jobId) {
        if (DEBUG) {
          console.debug('CredLens extractor did not find jobId', {
            url: jobUrl,
            parsedJobId: jobId
          });
        }
        return null;
      }

      const root = safeQuery(CredLensSelectors.root) || document.body;
      let companyName = normalizeText(queryText(CredLensSelectors.company, root));
      let jobTitle = normalizeText(queryText(CredLensSelectors.title, root));
      let postedDate = normalizeText(queryText(CredLensSelectors.postedDate, root));
      const description = normalizeText(queryText(CredLensSelectors.description, root));
      const criteriaTexts = queryAllText(CredLensSelectors.criteriaItems, root);
      let employmentType = extractEmploymentType(criteriaTexts);
      let location = extractLocation(criteriaTexts);

      if (!jobTitle) {
        jobTitle = findHeadingText(root) || findHeadingText(document.body);
      }
      if (!companyName) {
        companyName = findCompanyText(root) || findCompanyText(document.body);
      }
      if (!postedDate) {
        postedDate = findPostedDateText(root) || findPostedDateText(document.body);
      }
      if (!location) {
        location = findLocationText(root) || findLocationText(document.body);
      }
      if (!employmentType) {
        employmentType = findEmploymentTypeText(root) || findEmploymentTypeText(document.body);
      }

      const candidateJobUrl = findJobLink(root) || findJobLink(document.body);
      const finalJobUrl = candidateJobUrl || jobUrl;

      if (DEBUG) {
        console.debug('CredLens extracted job metadata', {
          jobId,
          companyName,
          jobTitle,
          postedDate,
          employmentType,
          location,
          jobUrl: finalJobUrl
        });
      }

      return {
        job_id: jobId,
        company_name: companyName || null,
        job_title: jobTitle || null,
        posted_date: postedDate || null,
        job_url: finalJobUrl,
        job_description: description || null,
        employment_type: employmentType || null,
        location: location || null
      };
    } catch (error) {
      console.warn('CredLens extractor failed', error);
      return null;
    }
  }
}

class CredLensBadge {
  static ensureStyles() {
    if (document.getElementById(TASK_IDS.styleTag)) {
      return;
    }

    const style = document.createElement('style');
    style.id = TASK_IDS.styleTag;
    style.textContent = `
      #${TASK_IDS.badgeRoot} {
        max-width: 360px;
        border-radius: 12px;
        box-shadow: 0 12px 34px rgba(0,0,0,0.16);
        background: #111316;
        color: #f7f7f7;
        font-family: Arial, sans-serif;
        padding: 16px;
        margin-bottom: 16px;
        line-height: 1.4;
        border: 1px solid rgba(255,255,255,0.08);
      }
      #${TASK_IDS.badgeRoot} .credlens-title {
        font-size: 1rem;
        font-weight: 700;
        margin-bottom: 8px;
      }
      #${TASK_IDS.badgeRoot} .credlens-subtitle {
        font-size: 0.9rem;
        color: #c7c7c7;
      }
      #${TASK_IDS.badgeRoot} .credlens-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: rgba(255,255,255,0.08);
        border-radius: 999px;
        padding: 6px 10px;
        font-size: 0.82rem;
        margin-top: 10px;
      }
      #${TASK_IDS.badgeRoot} .credlens-status {
        display: block;
        color: #f5c530;
        margin-bottom: 6px;
        font-weight: 700;
      }
    `;
    document.head.appendChild(style);
  }

  static clear() {
    const existing = document.getElementById(TASK_IDS.badgeRoot);
    if (existing) {
      existing.remove();
    }
  }

  static render(scoreData, jobData) {
    this.clear();
    this.ensureStyles();

    const root = document.createElement('div');
    root.id = TASK_IDS.badgeRoot;

    const title = document.createElement('div');
    title.className = 'credlens-title';
    title.textContent = scoreData?.score != null ? `Credibility: ${scoreData.score}` : 'Limited data available';

    const status = document.createElement('div');
    status.className = 'credlens-status';
    status.textContent = scoreData?.confidence ? `${scoreData.confidence} confidence` : 'Limited confidence';

    const meta = document.createElement('div');
    meta.className = 'credlens-subtitle';
    meta.textContent = scoreData?.repost_count != null
      ? `${scoreData.repost_count} reposts · Open for ${scoreData.job_age_days || 'unknown'} days`
      : 'No repost data available yet.';

    const note = document.createElement('div');
    note.className = 'credlens-subtitle';
    note.textContent = jobData.company_name ? `${jobData.company_name} · ${jobData.job_title}` : 'Job metadata extracted successfully.';

    root.appendChild(title);
    root.appendChild(status);
    root.appendChild(meta);
    root.appendChild(note);

    const container = safeQuery(CredLensSelectors.root) || document.body;
    container.prepend(root);
  }
}

class CredLensTransport {
  static observe(payload) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: BACKEND_MESSAGE_TYPES.observe, payload }, resolve);
    });
  }

  static getScore(jobId) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: BACKEND_MESSAGE_TYPES.getScore, payload: { job_id: jobId } }, resolve);
    });
  }
}

class CredLensController {
  constructor() {
    this.detector = new LinkedInJobDetector((jobId) => this.onJobDetected(jobId));
    this.extractor = new LinkedInJobExtractor();
    this.lastObserved = null;
  }

  async waitForJobDetails(timeoutMs = 4000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (queryText(CredLensSelectors.title) || queryText(CredLensSelectors.company)) {
        return true;
      }
      await delay(250);
    }
    return false;
  }

  async onJobDetected(jobId) {
    await this.waitForJobDetails();
    const jobData = this.extractor.extract();
    if (!jobData) {
      if (DEBUG) {
        console.warn('CredLens extractor returned no data for jobId', jobId);
      }
      return;
    }

    if (this.lastObserved === jobData.job_id) {
      if (DEBUG) {
        console.debug('CredLens repeated job detected, skipping duplicate observe', jobData.job_id);
      }
      this.fetchAndRenderScore(jobData.job_id, jobData);
      return;
    }

    this.lastObserved = jobData.job_id;
    if (DEBUG) {
      console.info('CredLens observed job', jobData.job_id, jobData);
    }
    CredLensTransport.observe(jobData).then((response) => {
      if (DEBUG) {
        console.info('CredLens observe response', response);
      }
      if (response?.alreadyObserved) {
        console.info('CredLens already observed job', jobData.job_id);
      }
    }).catch((error) => {
      console.warn('CredLens observe failed in content script', error);
    });
    this.fetchAndRenderScore(jobData.job_id, jobData);
  }

  async fetchAndRenderScore(jobId, jobData) {
    const response = await CredLensTransport.getScore(jobId);
    if (response?.success && response.score) {
      CredLensBadge.render(response.score, jobData);
      return;
    }
    CredLensBadge.render(null, jobData);
  }

  start() {
    this.detector.start();
  }
}

(function bootstrap() {
  try {
    new CredLensController().start();
  } catch (error) {
    console.warn('CredLens bootstrap failed', error);
  }
})();
