import json
import re
from typing import Any, Dict, Optional

import requests
from bs4 import BeautifulSoup

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
                  '(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
}

JOB_SELECTORS = {
    'title': [
        'h1.jobs-unified-top-card__job-title',
        'h1.jobs-search__job-title',
        'h1.top-card-layout__title',
        'h1.jobs-details-top-card__job-title',
        'h1.jobs-details-top-card__headline',
    ],
    'company': [
        '.topcard__org-name-link',
        '.jobs-unified-top-card__company-name a',
        '.jobs-unified-top-card__company-name',
        '.jobs-search__company-name',
        '.jobs-details-top-card__company-url',
        '.jobs-details-top-card__company-name',
        'a[href*="/company/"]',
    ],
    'posted_date': [
        'time',
        '.posted-time-ago__text',
        '.jobs-unified-top-card__job-posted-date',
        '.jobs-details-top-card__bullet',
        '.jobs-search__job-details__subtitle',
    ],
    'description': [
        '.description__text',
        '.show-more-less-html__markup',
        '.jobs-description-content__text',
        '.jobs-search__job-details__content',
        '.jobs-description__content',
        '.jobs-unified-description__text',
        '.description__job-description',
    ],
    'criteria': [
        '.job-criteria__list-item',
        '.description__job-criteria-item',
        '.jobs-unified-top-card__job-insight',
        '.jobs-details-top-card__bullets li',
    ],
}

URL_JOB_ID_RE = re.compile(r'/jobs/view/(\d+)')


class JobMetadataError(Exception):
    pass


def normalize_text(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    return re.sub(r'\s+', ' ', value).strip()


def parse_job_id(url: str) -> Optional[str]:
    try:
        from urllib.parse import urlparse, parse_qs

        parsed = urlparse(url)
        path_match = URL_JOB_ID_RE.search(parsed.path)
        if path_match:
            return path_match.group(1)

        params = parse_qs(parsed.query)
        return params.get('currentJobId', params.get('jobId', [None]))[0]
    except Exception:
        return None


def parse_from_scripts(html: str, patterns: list[re.Pattern]) -> Optional[str]:
    for pattern in patterns:
        match = pattern.search(html)
        if match:
            return normalize_text(match.group(1))
    return None


def fetch_page(url: str, timeout: int = 10) -> str:
    response = requests.get(url, headers=HEADERS, timeout=timeout)
    if response.status_code != 200:
        raise JobMetadataError(f'LinkedIn returned {response.status_code} for {url}')
    return response.text


def extract_json_ld(soup: BeautifulSoup) -> Optional[Dict[str, Any]]:
    for script in soup.find_all('script', type='application/ld+json'):
        try:
            payload = json.loads(script.string or '')
        except Exception:
            continue
        if isinstance(payload, list):
            for entry in payload:
                if isinstance(entry, dict) and entry.get('@type') == 'JobPosting':
                    return entry
        if isinstance(payload, dict) and payload.get('@type') == 'JobPosting':
            return payload
    return None


def query_first_text(soup: BeautifulSoup, selectors: list[str]) -> Optional[str]:
    for selector in selectors:
        node = soup.select_one(selector)
        if node and node.get_text(strip=True):
            return normalize_text(node.get_text(separator=' '))
    return None


def query_list_text(soup: BeautifulSoup, selectors: list[str]) -> list[str]:
    result: list[str] = []
    for selector in selectors:
        for node in soup.select(selector):
            text = normalize_text(node.get_text(separator=' '))
            if text:
                result.append(text)
    return result


def derive_employment_type(criteria_texts: list[str]) -> Optional[str]:
    for text in criteria_texts:
        if 'employment type' in text.lower():
            parts = re.split(r'[:\u2013\-]', text)
            return normalize_text(parts[-1])
    return None


def derive_location(criteria_texts: list[str]) -> Optional[str]:
    for text in criteria_texts:
        if 'location' in text.lower():
            parts = re.split(r'[:\u2013\-]', text)
            return normalize_text(parts[-1])
    return None


def extract_job_metadata(url: str) -> Dict[str, Any]:
    html = fetch_page(url)
    soup = BeautifulSoup(html, 'html.parser')
    schema = extract_json_ld(soup)

    job_id = parse_job_id(url) or (schema.get('identifier') if schema else None)
    if not job_id:
        raise JobMetadataError('Unable to determine job ID from URL or page.')

    title = None
    company = None
    posted_date = None
    description = None
    employment_type = None
    location = None

    if schema:
        title = normalize_text(schema.get('title'))
        company = normalize_text(
            schema.get('hiringOrganization', {}).get('name') if isinstance(schema.get('hiringOrganization'), dict) else None
        )
        posted_date = normalize_text(schema.get('datePosted'))
        description = normalize_text(schema.get('description'))
        employment_type = normalize_text(schema.get('employmentType'))
        location_data = schema.get('jobLocation')
        if isinstance(location_data, dict):
            location = normalize_text(location_data.get('address', {}).get('addressLocality')) or normalize_text(location_data.get('address', {}).get('addressRegion'))
        elif isinstance(location_data, list) and location_data:
            first = location_data[0]
            if isinstance(first, dict):
                location = normalize_text(first.get('address', {}).get('addressLocality'))

    if not title:
        title = query_first_text(soup, JOB_SELECTORS['title'])
    if not company:
        company = query_first_text(soup, JOB_SELECTORS['company'])
    if not posted_date:
        posted_date = query_first_text(soup, JOB_SELECTORS['posted_date'])
    if not description:
        description = query_first_text(soup, JOB_SELECTORS['description'])

    if not title:
        title = parse_from_scripts(html, [
            re.compile(r'"title"\s*:\s*"([^"]+)"'),
            re.compile(r'"jobTitle"\s*:\s*"([^"]+)"'),
        ])
        if not title:
            candidate = soup.select_one('h1')
            title = normalize_text(candidate.get_text(separator=' ')) if candidate else None
    if not company:
        company = parse_from_scripts(html, [
            re.compile(r'"companyName"\s*:\s*"([^"]+)"'),
            re.compile(r'"hiringOrganization"\s*:\s*\{[^\}]*"name"\s*:\s*"([^"]+)"'),
            re.compile(r'"company"\s*:\s*\{[^\}]*"name"\s*:\s*"([^"]+)"')
        ])
        if not company:
            candidate = soup.select_one('[data-test-company-name]')
            company = normalize_text(candidate.get_text(separator=' ')) if candidate else None
    if not posted_date:
        candidate = soup.find(string=re.compile(r'\bago\b', re.I))
        posted_date = normalize_text(candidate) if candidate else None

    criteria_texts = query_list_text(soup, JOB_SELECTORS['criteria'])
    if not employment_type:
        employment_type = derive_employment_type(criteria_texts)
    if not location:
        location = derive_location(criteria_texts)

    if description and len(description) > 500:
        description = description[:2000].strip()

    return {
        'job_id': job_id,
        'job_url': url,
        'company_name': company,
        'job_title': title,
        'posted_date': posted_date,
        'job_description': description,
        'employment_type': employment_type,
        'location': location,
        'source': 'linkedin',
        'schema_found': bool(schema),
    }
