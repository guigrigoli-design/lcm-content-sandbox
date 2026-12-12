#!/usr/bin/env bash
# Disposable CI only. Observe actual lock waits using independent sessions.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
q(){ psql -X -v ON_ERROR_STOP=1 -qAt -c "$1"; }
actor=11111111-1111-4111-8111-111111111111
sid=22222222-2222-4222-8222-222222222222
reserve(){ printf "set session authorization lcm_journal_writer; select lcm_content_reservation.reserve_intent('%s','%s','%s',repeat('c',40),'data_intro.json');" "$1" "$actor" "$sid"; }
wait_state(){ local name=$1; local condition=$2; for i in $(seq 1 80); do
 if [[ $(q "select count(*) from pg_stat_activity where application_name='$name' and ($condition)") == 1 ]]; then return 0; fi
 sleep .1
 done; echo "expected state not reached: $name" >&2; return 1; }
q "update public.lcm_profiles set active=true,session_valid_after=now()-interval '1 day'; update auth.sessions set created_at=now()-interval '1 minute',refreshed_at=null,not_after=now()+interval '10 minutes';"
d1=$(printf '%064x' 101)
# Revocation locks first; the reserve must wait and then reject the changed profile.
PGAPPNAME=lcm_revoke_first q "begin; update public.lcm_profiles set active=false where user_id='$actor'; select pg_sleep(4); commit;" > "$tmp/revoke" & a=$!
wait_state lcm_revoke_first "wait_event='PgSleep'"
PGAPPNAME=lcm_reserve_second q "$(reserve "$d1")" > "$tmp/reserve" & b=$!
wait_state lcm_reserve_second "wait_event_type='Lock'"
wait "$a"; wait "$b"
test "$(cat "$tmp/reserve")" = f
test "$(q "select count(*) from lcm_expanded_intent.reservations where digest='$d1'")" = 0
# Reservation locks first; revocation must wait until transaction finishes.
q "update public.lcm_profiles set active=true where user_id='$actor';"
d2=$(printf '%064x' 102)
PGAPPNAME=lcm_reserve_first q "begin; $(reserve "$d2") select pg_sleep(4); commit;" > "$tmp/reserve2" & a=$!
wait_state lcm_reserve_first "wait_event='PgSleep'"
PGAPPNAME=lcm_revoke_second q "update public.lcm_profiles set active=false where user_id='$actor';" > "$tmp/revoke2" & b=$!
wait_state lcm_revoke_second "wait_event_type='Lock'"
wait "$a"; wait "$b"
test "$(tr -d '\n' < "$tmp/reserve2")" = t
test "$(q "select count(*) from lcm_expanded_intent.reservations where digest='$d2'")" = 1
d3=$(printf '%064x' 103)
test "$(q "$(reserve "$d3")")" = f
echo TRANSACTIONAL_REVOCATION_RACE_OK
