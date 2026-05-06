import sys
from pprint import pprint

from job_metadata import extract_job_metadata, JobMetadataError


def main() -> int:
    if len(sys.argv) != 2:
        print('Usage: python fetch_job_metadata.py <linkedin_job_url>')
        return 1

    url = sys.argv[1]
    try:
        metadata = extract_job_metadata(url)
        pprint(metadata)
        return 0
    except JobMetadataError as exc:
        print(f'Error: {exc}')
        return 1
    except Exception as exc:
        print(f'Unexpected failure: {exc}')
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
