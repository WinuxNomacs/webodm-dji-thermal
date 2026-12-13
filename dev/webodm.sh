#!/usr/bin/env bash
# A WebODM checkout in dev mode, with this repo's plugin mounted (see dev/compose.yml).
#   [DT_WEBODM=4.1.1] dev/webodm.sh up | down | logs [service] | ps | <any docker compose command>
# WebODM 4.0.0 (the default): ignored/WebODM, port 8002, livereload 35731, containers dt-webapp, dt-worker, ...
# WebODM 4.1.1 (DT_WEBODM=4.1.1): ignored/WebODM-4.1.1 (a worktree of it), port 8003, livereload 35732, containers
# dt41-webapp, dt41-worker, ..., project and volumes webodm-dji-thermal-41: the plugin is checked on both, the oldest
# version it supports and the latest.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"

# Each version's images, pinned by digest: a tag can be pushed again (v3.3.2's was, on 2026-11-04), and a local
# `latest` tag can be another build (a fork's). Upgrading: move ignored/WebODM to the new tag, pull its images,
# move the digests here, `dev/webodm.sh up`, run the tests.
case "${DT_WEBODM:=4.0.0}" in
    4.0.0)
        webodm="$repo/ignored/WebODM" project=webodm-dji-thermal DT_PREFIX=dt port=8002 livereload=35731
        export DT_WEBAPP_IMAGE=webodm/webodm_webapp@sha256:4572838208348c189fce3bfeabd1eaa08285efd841520ff2f08460611aac14a5 ;;
    4.1.1)
        webodm="$repo/ignored/WebODM-4.1.1" project=webodm-dji-thermal-41 DT_PREFIX=dt41 port=8003 livereload=35732
        export DT_WEBAPP_IMAGE=webodm/webodm_webapp@sha256:ccdd3d46cbc5b5517d19238ba980642468a668e68532ba1bb0434a1450bc10da ;;
    *) echo "DT_WEBODM: 4.0.0 or 4.1.1" >&2; exit 1 ;;
esac
# The same for both: their compose files name the same database and broker
export DT_DB_IMAGE=webodm/webodm_db@sha256:6d43e32ec24c388c5d5975bf6462d21abd6959af3c43d146a2473c1db4d5019c
export DT_BROKER_IMAGE=valkey/valkey@sha256:bf09d58e96d6b4524a15396b65b242bbe18beebbcc15a04d8ee75ddac62fae0b
export DT_NODE_IMAGE=webodm/nodeodx@sha256:f3621054cec0829ff8d94272fa4ec9138621f034135ff9a792fe309bd7d964ad
if [ ! -d "$webodm" ]; then
    echo "No WebODM checkout at $webodm (CLAUDE.md, Dev environment, says how to make it)" >&2; exit 1
fi
export DT_PREFIX
export WO_PORT="${WO_PORT:-$port}" DT_LIVERELOAD_PORT="${DT_LIVERELOAD_PORT:-$livereload}"
export WO_HOST=localhost WO_DEBUG=YES WO_DEV=YES WO_BROKER=redis://broker WO_DEFAULT_NODES=1
export WO_MEDIA_DIR=appmedia WO_DB_DIR=dbdata WO_SECRET_KEY="${WO_SECRET_KEY:-}"
# DT_PLUGIN_DIR=<empty dir> runs WebODM without the mounted plugin (the release check installs the zip instead)
export DT_PLUGIN_DIR="${DT_PLUGIN_DIR:-$repo/dji-thermal}"
# The tests' images, never in git: DJI's SDK sample images (one folder per camera) and a real flight's images.
# Set in the environment or in .env (untracked); unset, an empty folder is mounted and those tests are skipped.
if [ -f "$repo/.env" ]; then set -a; . "$repo/.env"; set +a; fi
mkdir -p "$repo/dev/no-images"
export DT_SAMPLES_DIR="${DT_SAMPLES_DIR:-$repo/dev/no-images}" DT_FLIGHT_DIR="${DT_FLIGHT_DIR:-$repo/dev/no-images}"
# DJI's Thermal SDK zip as DJI's site gives it (DT_SDK_ZIP), for the tests that install it; unset, an empty file
touch "$repo/dev/no-images/no-sdk.zip"
export DT_SDK_ZIP="${DT_SDK_ZIP:-$repo/dev/no-images/no-sdk.zip}"

# The processing node is dev/compose.yml's: WebODM's own file for it was renamed in 4.0.0
compose=(docker compose -p "$project" --project-directory "$webodm"
         -f "$webodm/docker-compose.yml" -f "$webodm/docker-compose.dev.yml" -f "$repo/dev/compose.yml")

# The anonymous volumes of the project's containers (named data volumes, such as appmedia and dbdata, are not)
anon_volumes() {
    "${compose[@]}" ps -aq | xargs -r docker inspect -f '{{range .Mounts}}{{if eq .Type "volume"}}{{.Name}} {{end}}{{end}}' |
        tr ' ' '\n' | grep -E '^[0-9a-f]{64}$' || true
}
# Removes those of them no container uses any more: neither `up --renew-anon-volumes` nor `down` removes them, and
# each holds a copy of the image's folders (about 0.5 GB)
drop_unused() {
    local v
    for v in "$@"; do
        [ -z "$(docker ps -aq --filter "volume=$v")" ] && docker volume rm "$v" >/dev/null || true
    done
}

case "${1:-}" in
    # New anonymous volumes: the dev compose keeps the image's venv in one, which a new image must not reuse
    up) shift; old=$(anon_volumes); "${compose[@]}" up -d --renew-anon-volumes "$@"; drop_unused $old ;;
    down) shift; old=$(anon_volumes); "${compose[@]}" down --remove-orphans "$@"; drop_unused $old ;;
    logs) shift; exec "${compose[@]}" logs -f --tail 100 "$@" ;;
    "") sed -n '2,7p' "$0"; exit 1 ;;
    *) exec "${compose[@]}" "$@" ;;
esac
