#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export YW_WORKERD="$(command -v workerd)"
test -x "$YW_WORKERD"
"$YW_WORKERD" --version
export YW_LAB_E7=rpc
bash ../e5/laboratorio.sh '^W7'
