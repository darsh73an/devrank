#!/usr/bin/env bash
# No external database arguments. Run as an unprivileged operator on a test host.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
export PATH="$(pg_config --bindir):$PATH"
for name in ${!PG@}; do unset "$name"; done
unset DATABASE_URL
dir=$(mktemp -d)
started=false
cleanup() {
  if "$started"; then
    pg_ctl -D "$dir/data" -m fast stop >/dev/null || return 1
  fi
  if [[ ! -e "$dir/data/postmaster.pid" && -f "$dir/drill" ]]; then
    node -e 'require("node:fs").rmSync(process.argv[1], {recursive:true})' "$dir"
  fi
}
trap cleanup EXIT
touch "$dir/drill"
port=$(node -e 'const s=require("node:net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
node -e 'console.log(require("node:crypto").randomBytes(24).toString("hex"))' >"$dir/password"
initdb -D "$dir/data" -U drill --auth-host=scram-sha-256 --auth-local=trust --pwfile="$dir/password" >/dev/null
pg_ctl -D "$dir/data" -l "$dir/log" -o "-p $port -h 127.0.0.1 -k $dir" start >/dev/null
started=true
export PGHOST=127.0.0.1 PGPORT="$port" PGUSER=drill PGPASSWORD="$(cat "$dir/password")"
sql() { psql -X -qAt -v ON_ERROR_STOP=1 -d "$PGDATABASE" "$@"; }
target() {
  export PGDATABASE="$1"
  [[ "$(sql -c 'SHOW data_directory')" == "$dir/data" ]]
  [[ "$(sql -c 'SELECT current_database()')" == "$PGDATABASE" ]]
  export DATABASE_URL="postgresql://drill:$PGPASSWORD@127.0.0.1:$port/$PGDATABASE"
}
target postgres
createdb source_drill
createdb restored_drill
target source_drill
prisma=../../node_modules/.bin/prisma
"$prisma" migrate deploy >"$dir/migrate" 2>&1
NODE_ENV=production ../../node_modules/.bin/tsx prisma/seed.ts --rules-only >"$dir/seed" 2>&1
[[ "$(sql -c 'SELECT count(*) FROM "User"')" == 0 ]]
[[ "$(sql -c 'SELECT count(*) FROM "RoleScoringRule" WHERE "isActive"')" == 4 ]]
sql <<'SQL'
BEGIN;
INSERT INTO "User" (id,"clerkUserId","updatedAt") VALUES ('fixture','user_fixture',now());
INSERT INTO "CandidateProfile" (id,"userId","updatedAt") VALUES ('profile','fixture',now());
INSERT INTO "CandidateConsent" (id,"candidateProfileId",purpose,granted,"policyVersion","updatedAt")
VALUES ('consent','profile','data_collection',true,'1',now());
INSERT INTO "SupportTicket" (reference,"submissionKey",name,email,category,subject,message,"updatedAt")
VALUES ('ticket','key','Fixture','guest@example.test','Technical issues','Probe','Example',now());
INSERT INTO "SupportReply" (id,reference,administrator,message,"guestState","guestRecordedAt")
VALUES ('reply','ticket',true,'Example','StaffConfirmed',now());
COMMIT;
SQL
history() {
  sql -c 'SELECT migration_name,checksum FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name'
}
history >"$dir/history"
[[ -s "$dir/history" ]]
pg_dump -Fc --no-owner --no-acl -f "$dir/backup" "$PGDATABASE"
target restored_drill
pg_restore --exit-on-error --single-transaction --no-owner --no-acl -d "$PGDATABASE" "$dir/backup"
history | cmp "$dir/history" -
[[ "$(sql -c 'SELECT count(*) FROM "RoleScoringRule" WHERE "isActive"')" == 4 ]]
[[ "$(sql -c 'SELECT count(*) FROM "User" u JOIN "CandidateProfile" p ON p."userId"=u.id JOIN "CandidateConsent" c ON c."candidateProfileId"=p.id WHERE c.granted')" == 1 ]]
[[ "$(sql -c "SELECT count(*) FROM \"SupportTicket\" JOIN \"SupportReply\" USING (reference) WHERE \"guestState\"='StaffConfirmed' AND \"guestRecordedAt\" IS NOT NULL")" == 1 ]]
"$prisma" migrate status >"$dir/status" 2>&1
"$prisma" migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code >"$dir/drift" 2>&1
echo "Isolated restore passed. Verified rules, consent, guest response, migration history and schema."
