"""Tests for the YouTube search script, run as a command with a stand-in yt-dlp on PATH.

Run from the repo root:
    uv run --no-project --with pytest pytest plugins/media-tools/tests -q
"""

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "skills/youtube-search/scripts/yt_search.py"


@pytest.fixture
def search(tmp_path):
    def run(*args, videos=(), too_old=(), stderr="", code=0):
        """Run the script; the stand-in prints these videos in the shape the mode asks for.

        too_old: ids that yt-dlp reads and --dateafter then drops. Like the real one, it still
        prints a `--print pre_process:` line for them.
        """
        stub = tmp_path / "yt-dlp"
        stub.write_text(
            f"#!{sys.executable}\nimport json, sys\n"
            f"videos = json.loads({json.dumps(json.dumps(list(videos)))})\n"
            "if '--dump-single-json' in sys.argv:\n"
            f"    print(json.dumps({{'entries': videos}}) if videos or not {code} else 'null')\n"
            "else:\n"
            f"    for id in {list(too_old)!r} + [v['id'] for v in videos]:\n"
            "        for arg in sys.argv:\n"
            "            if arg.startswith('pre_process:'): print(arg.split(':', 1)[1].replace('%(id)s', id))\n"
            "    print('\\n'.join(map(json.dumps, videos)))\n"
            f"sys.stderr.write({stderr!r})\nsys.exit({code})\n")
        stub.chmod(0o755)
        return subprocess.run([sys.executable, "-B", str(SCRIPT), "cats", *args], capture_output=True, text=True,
                              env=os.environ | {"PATH": f"{tmp_path}{os.pathsep}{os.environ['PATH']}"})
    return run


def video(n, **fields):
    return {"id": f"v{n}", "title": f"Video {n}", "view_count": n, "duration": 60} | fields


@pytest.mark.parametrize("mode", [(), ("--full",), ("--json",)])
def test_a_failed_search_is_not_reported_as_no_results(search, mode):
    done = search(*mode, stderr="ERROR: older line\nERROR: HTTP Error 403: Forbidden\n", code=1)
    assert done.returncode == 1
    assert done.stdout == ""
    assert "HTTP Error 403: Forbidden" in done.stderr


@pytest.mark.parametrize("mode", [(), ("--full",)])
def test_rows_survive_when_yt_dlp_fails_on_some_videos(search, mode):
    done = search("--json", *mode, videos=[video(1)], stderr="ERROR: Video unavailable\n", code=1)
    assert done.returncode == 0
    assert [v["id"] for v in json.loads(done.stdout)] == ["v1"]


def test_one_unavailable_video_beside_filtered_ones_is_no_results(search):
    done = search("--months", "1", too_old=["v1", "v2"], stderr="ERROR: [youtube] v3: Video unavailable\n", code=1)
    assert done.returncode == 0
    assert "No results found" in done.stdout
    assert "Video unavailable" in done.stderr


def test_an_empty_result_is_not_an_error(search):
    done = search()
    assert done.returncode == 0
    assert "No results found" in done.stdout


def test_months_keeps_every_video_yt_dlp_returned(search):
    # yt-dlp has already applied the date limit, in calendar months
    old = video(1, upload_date="20200101")
    done = search("--months", "12", "--json", videos=[old])
    assert [v["id"] for v in json.loads(done.stdout)] == ["v1"]


def test_the_heading_says_how_many_hits_were_searched(search):
    done = search("--sort", "views", videos=[video(n) for n in range(1, 31)])
    assert "(10 results, any date, from the top 30 by relevance)" in done.stdout
    assert done.stdout.index("Video 30") < done.stdout.index("Video 29")
    assert done.stderr == ""


def test_asking_for_more_than_the_cap_says_so(search):
    done = search("-n", "80", "--json", videos=[video(n) for n in range(1, 51)])
    assert len(json.loads(done.stdout)) == 50
    assert "50" in done.stderr and "80" in done.stderr
