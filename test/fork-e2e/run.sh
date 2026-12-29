#!/bin/bash
# end-to-end test of the recording part, about 2.5 minutes. needs Docker, and no Mirakurun, tuner or DB
# usage: test/fork-e2e/run.sh [source dir]   the source dir gets node_modules and dist; everything else goes to a temporary dir
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
APP=$(cd "${1:-$HERE/../..}" && pwd)
IMAGE=node:18-bookworm # same Node as Dockerfile.debian
RUN=$(mktemp -d)
trap 'rm -rf "$RUN"' EXIT
DOCKER="docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -w /app -v $APP:/app"

[ -d "$APP/node_modules" ] || $DOCKER $IMAGE npm ci --no-audit --no-fund
$DOCKER $IMAGE npx tsc

mkdir -p "$RUN"/{config,data,logs,recorded,thumbnail,drop} "$RUN"/logs/{Operator,Service,EPGUpdater}
cp "$APP"/config/*.template "$RUN/config/"
for x in operator service epgUpdater; do cp "$APP/config/${x}LogConfig.sample.yml" "$RUN/config/${x}LogConfig.yml"; done
sed -e 's#^mirakurunPath:.*#mirakurunPath: http://localhost:40772#' -e '/^isEnabledDropCheck:/d' "$APP/config/config.yml.template" > "$RUN/config/config.yml"
printf '\nisEnabledDropCheck: true\ndropLog: /app/drop\n' >> "$RUN/config/config.yml"
cp -r "$APP/dist" "$RUN/dist"
# shorter waits, otherwise it would take more than 10 minutes
sed -i 's/PREP_TIME = 15 \* 1000/PREP_TIME = 3000/; s/RESPONSE_TIMEOUT = 30 \* 1000/RESPONSE_TIMEOUT = 3000/' "$RUN/dist/model/operator/recording/IRecordingStreamCreator.js"

MOUNTS=""
for x in config data logs recorded thumbnail drop dist; do mkdir -p "$APP/$x"; MOUNTS="$MOUNTS -v $RUN/$x:/app/$x"; done
$DOCKER $MOUNTS -v "$HERE:/fork-e2e:ro" $IMAGE node /fork-e2e/e2e.js || { grep -hE 'ERROR|FATAL' "$RUN"/logs/*/system.log | tail -30; exit 1; }
