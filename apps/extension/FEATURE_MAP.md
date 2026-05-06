# CredLens Extension Product Surface

## Core Responsibilities

The extension is designed around four jobs:

1. Detect jobs
2. Extract signals
3. Communicate with backend
4. Display credibility insights

Everything else is secondary.

## Architecture

- Detector: watches LinkedIn route changes and DOM readiness
- Extractor: pulls job_id, company_name, job_title, posted_date, job_url, job_description, employment_type, location
- Deduplicator: caches observed job IDs locally to prevent duplicate backend submissions
- Transport Layer: sends observations to `POST /observe` and fetches scores from `GET /score`
- Score Fetcher: returns cached or remote credibility data
- UI Renderer: injects badge into the LinkedIn job page
- Cache: lightweight TTL cache for observations and score data

## MVP Scope

Implement first:

- Detect LinkedIn job pages
- Extract job metadata robustly
- Send observations asynchronously
- Fetch score data
- Inject a credibility badge and update it on SPA route changes

## Not included in MVP

- auth and user accounts
- analytics dashboard
- settings pages
- sync storage and cross-browser packaging
- manual feedback UI
- remote selector management
