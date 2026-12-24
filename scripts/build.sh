#!/usr/bin/env bash
# Rebuild everything from the raw IRA workbooks: long table -> panel -> views, site data, Excel, standard file.
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONPATH=src
python -m ugins.extract
python -m ugins.panel
python -m ugins.views
python tools/country_profile.py
python tools/register.py
