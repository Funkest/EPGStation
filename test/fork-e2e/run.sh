#!/bin/bash
# end-to-end test of the recording part, about 2.5 minutes. needs Docker, and no Mirakurun, tuner or DB
# usage: test/fork-e2e/run.sh [source dir]   the source dir gets node_modules and dist; everything else goes to a temporary dir
# FORK_E2E_DB=mysql: with a MariaDB of its own, as in production, instead of SQLite
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
APP=$(cd "${1:-$HERE/../..}" && pwd)
IMAGE=${NODE_IMAGE:-node:24.24.0-bookworm} # same Node as Dockerfile.debian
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
sed -i 's/PREP_TIME = 15 \* 1000/PREP_TIME = 3000/; s/RESPONSE_TIMEOUT = 30 \* 1000/RESPONSE_TIMEOUT = 4000/' "$RUN/dist/model/operator/recording/IRecordingStreamCreator.js"
sed -i 's/TIMER_CHECK_INTERVAL = 60 \* 1000/TIMER_CHECK_INTERVAL = 7000/' "$RUN/dist/model/operator/recording/RecorderModel.js"

NET=""
if [ "${FORK_E2E_DB:-sqlite}" = mysql ]; then
    DB=fork-e2e-db-$$
    trap 'docker stop -t 2 $DB > /dev/null; rm -rf "$RUN"' EXIT
    docker run -d --rm --name $DB -e MARIADB_RANDOM_ROOT_PASSWORD=1 -e MARIADB_DATABASE=epgstation -e MARIADB_USER=epgstation -e MARIADB_PASSWORD=epgstation \
        mariadb:11.4 --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci > /dev/null
    for _ in $(seq 60); do docker exec $DB mariadb -h127.0.0.1 -uepgstation -pepgstation -e 'select 1' epgstation > /dev/null 2>&1 && break; sleep 1; done
    NET="--network container:$DB"
    sed -i 's/^dbtype:.*/dbtype: mysql\nmysql:\n    host: 127.0.0.1\n    port: 3306\n    user: epgstation\n    password: epgstation\n    database: epgstation\n    charset: utf8mb4/' "$RUN/config/config.yml"
fi

MOUNTS=""
for x in config data logs recorded thumbnail drop dist; do mkdir -p "$APP/$x"; MOUNTS="$MOUNTS -v $RUN/$x:/app/$x"; done
$DOCKER $NET $MOUNTS -v "$HERE:/fork-e2e:ro" $IMAGE node /fork-e2e/e2e.js || { grep -hE 'ERROR|FATAL' "$RUN"/logs/*/system.log | tail -30; exit 1; }
