from fastapi import FastAPI, HTTPException, Query, Request

from job_metadata import JobMetadataError, extract_job_metadata

app = FastAPI(
    title='CredLens Job Metadata API',
    description='Simple backend service to fetch LinkedIn job metadata and return it as JSON.',
    version='0.1.0'
)

observed_jobs = {}


@app.post('/observe')
async def observe_job(request: Request):
    payload = await request.json()
    job_id = payload.get('job_id')
    if not job_id:
        raise HTTPException(status_code=400, detail='Missing job_id in payload')

    existing = observed_jobs.get(job_id)
    if existing == payload:
        print(f'Observe duplicate ignored: {job_id}')
        return {'success': True, 'status': 'duplicate', 'job_id': job_id}

    observed_jobs[job_id] = payload
    print(f'Observed job: {job_id}')
    print(payload)
    return {'success': True, 'status': 'stored', 'job_id': job_id}


@app.get('/metadata')
async def get_metadata(url: str = Query(..., description='Full LinkedIn job URL')):
    try:
        return extract_job_metadata(url)
    except JobMetadataError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f'Unexpected error: {exc}')


@app.get('/score')
async def get_score(job_id: str = Query(..., description='Job ID to score')):
    return {
        'score': 68,
        'repost_count': 1,
        'job_age_days': 12,
        'confidence': 'medium'
    }
