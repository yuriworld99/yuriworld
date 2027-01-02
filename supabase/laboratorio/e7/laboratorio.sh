#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export YW_LAB_E7=1
bash ../e5/laboratorio.sh "${1:-^T7}"
