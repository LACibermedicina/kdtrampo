#!/usr/bin/env bash
# Atualiza o KD.trampo para a última versão do GitHub.
set -euo pipefail
git -C /opt/kdtrampo pull --ff-only
systemctl restart kdtrampo
. /etc/kdtrampo.env; sleep 1; curl -fsS "http://127.0.0.1:$PORT/saude" && echo " ok"
