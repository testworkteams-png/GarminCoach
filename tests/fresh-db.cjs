// Yalnız bellekte PostgreSQL. PGlite 0.6.3, uygulamaya bağımlılık eklemeden PGLITE_PATH ile de çalışır.
const {PGlite} = require(process.env.PGLITE_PATH || "@electric-sql/pglite");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const engine = fs.readFileSync("supabase/functions/garmin-coach-engine/index.ts","utf8");
const rank = new Function(stripTypeScriptTypes(engine.slice(engine.indexOf("function challengeRank("),engine.indexOf("const trSteps =")))+"return challengeRank;")();

(async()=>{
  const db = new PGlite();
  const query = async(sql,params=[]) => (await db.query(sql,params)).rows;
  const one = async(...args) => (await query(...args))[0];
  try {
    // Supabase oturumunun ve eski tabloların bu testler için gerekli alanları.
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key default gen_random_uuid());
      create function auth.uid() returns uuid language sql as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      grant usage on schema auth to authenticated;
      create table athlete_settings(role text default 'user', updated_at timestamptz, user_id uuid primary key, display_name text, device_brand text,
        deletion_requested_at timestamptz, is_active boolean default true, notif_prefs jsonb not null default '{}');
      create table daily_biometrics(user_id uuid, log_date date, steps int, updated_at timestamptz default now(), primary key(user_id,log_date));
      create table activities(user_id uuid,start_time_local timestamptz,activity_type text,duration_seconds int,
        source_app text,session_comparison jsonb);
      create table notifications(type text);
      create table medications(id uuid);
      create table medication_logs(id uuid);
      create table user_push_tokens(id uuid);
    `);
    const dir="supabase/migrations/";
    for (const name of fs.readdirSync(dir).sort().filter(n=>n.endsWith(".sql") && !n.includes("cron") &&
      (n.includes("challenge") || /^2026121300000[1-5]_/.test(n)))) {
      await db.exec(fs.readFileSync(dir+name,"utf8"));
    }
    for (const name of ["20261209000013_feature_flags_home_layout.sql","20261215000001_fresh_flag_insert.sql"]) {
      await db.exec(fs.readFileSync(dir+name,"utf8"));
    }
    const users = await query("insert into auth.users select gen_random_uuid() from generate_series(1,4) returning id");
    const [a,b,c,d] = users.map(r=>r.id);
    const login = async id=>{
      await db.exec("reset role");
      await query("select set_config('request.jwt.claim.sub',$1,false)",[id||""]);
      await db.exec(id?"set role authenticated":"set role anon");
    };
    const monday = (await one("select date_trunc('week',now() at time zone 'Europe/Istanbul')::date::text as day")).day;
    for (const id of [a,b,c,d]) {
      await query("insert into athlete_settings(user_id,display_name,device_brand) values ($1,$2,'garmin')",[id,"Örnek "+(id===a?"Bir":"İki")]);
      await query("insert into daily_biometrics(user_id,log_date,steps,steps_manual) values ($1,$2,123,$3),($1,$2::date+1,900,true),($1,$2::date-1,450,$3)",[id,monday,id===d]);
      await query("insert into manual_biometrics(user_id,log_date,steps) values ($1,$2,999)",[id,monday]);
    }
    await query("update athlete_settings set notif_prefs= $1 where user_id=$2",[{health:false,challenge:true},b]);
    await db.exec("grant select, insert, update(feature_flags) on athlete_settings to authenticated");
    await login(b);
    const flag = "select admin_set_feature_flag($1,'fresh_beta',$2) as flags";
    await assert.rejects(query(flag,[b,true]),{code:"42501"});
    await assert.rejects(query("select admin_feature_flags()"),{code:"42501"});
    const initial = await one(`insert into athlete_settings(user_id,feature_flags) values(gen_random_uuid(),'{"fresh_beta":true}') returning feature_flags`);
    assert.deepEqual(initial.feature_flags,{});
    const direct = await one(`update athlete_settings set feature_flags='{"fresh_beta":true}' where user_id=$1 returning feature_flags`,[b]);
    assert.deepEqual(direct.feature_flags,{});
    await db.exec("reset role");
    await query("delete from athlete_settings where user_id not in (select id from auth.users)");
    await query("update athlete_settings set role='admin' where user_id=$1",[a]);
    await login(a);
    assert.equal((await one(flag,[b,true])).flags.fresh_beta,true);
    const flags = (await one("select admin_feature_flags() as list")).list;
    assert.deepEqual(flags.filter(r=>r.feature_flags.fresh_beta).map(r=>r.user_id),[b]);
    assert.deepEqual((await one(flag,[b,false])).flags,{});
    await db.exec("reset role");
    await query("update athlete_settings set role='user' where user_id=$1",[a]);
    console.log("Fresh beta · yönetici açma, geri alma ve öz yetkilendirme engeli geçti.");
    const insert = "insert into activities values ($1,now()::date,'walking',600,'manual','{\"manual_entry\":true}')";
    await query(insert,[a]);
    await assert.rejects(query(insert,[a]),{code:"23505"});
    await query(insert,[b]);
    await login(a);
    assert.deepEqual(await query("select user_id from manual_biometrics"),[{user_id:a}]);
    await assert.rejects(query("delete from manual_biometrics"),{code:"42501"});
    const enter = (action,value,consent=true)=>one("select challenge_enter($1,$2,$3) as enabled",[action,value,consent]);
    await assert.rejects(enter("create","Deneme",false),/onayı/);
    assert.equal((await enter("create","Deneme")).enabled,false);
    const {group_id:g,invite_code:code} = await one("select * from challenge_my_group()");
    await login(null);
    const info = await one("select * from challenge_invite_info($1)",[code]);
    assert.equal(info.owner_name,"Bir arkadaşın");
    await assert.rejects(enter("join",code),{code:"42501"});
    await login(b);
    const preview = await one("select * from challenge_preview($1)",[code]);
    assert.equal(Number(preview.my_steps),123);
    assert.equal(preview.member_count,1);
    assert(!("display_name" in preview));
    const board = ()=>query("select * from challenge_leaderboard($1)",[g]);
    const podium = ()=>query("select * from challenge_podium($1)",[g]);
    await assert.rejects(board(),/onayla/);
    await assert.rejects(enter("join",code,false),/onay/);
    assert.equal((await enter("join",code)).enabled,true);
    await login(c);
    await enter("join",code);
    await db.exec("reset role");
    await query("update challenge_members set joined_at=now()-interval '1 hour' where user_id=$1",[a]);
    await query("update challenge_members set joined_at=now()-interval '30 min' where user_id=$1",[b]);
    const weekly = await query("select * from challenge_week_board($1)",[monday]);
    const ranked = rank([...weekly].reverse()).get(g);
    assert.deepEqual(ranked.map(r=>r.user_id),[a,b,c]);
    for (const r of ranked) {
      assert.equal(r.steps,123);
      await query("insert into challenge_week_results(group_id,week_start,user_id,rank,steps) values ($1,$2::date-7,$3,$4,$5)",[g,monday,r.user_id,r.rank,r.steps]);
    }
    await login(d);
    await assert.rejects(enter("join",code),/saat/);
    assert.deepEqual(await podium(),[]);
    await assert.rejects(query("select * from challenge_week_board($1)",[monday]),{code:"42501"});
    await login(a);
    const list = await board();
    assert.equal(list.length,3);
    assert(list[0].is_me);
    assert.equal(list[0].display_name,"Örnek B.");
    const days = await query("select * from challenge_member_days($1,$2)",[g,list[0].member_ref]);
    assert.equal(days.length,7);
    assert.equal(days.reduce((s,r)=>s+Number(r.day_steps),0),Number(list[0].steps));
    assert.deepEqual((await podium()).map(r=>r.rank),[1,2,3]);
    await login(a);
    assert.equal((await one("select * from challenge_my_group()")).auto_renew,false);
    assert.equal((await one("select challenge_set_auto_renew($1,true) as on",[g])).on,true);
    assert.equal((await one("select * from challenge_my_group()")).auto_renew,true);
    await login(b);
    await assert.rejects(query("select challenge_set_auto_renew($1,false)",[g]),/kurucusu/);
    // Adım 2: bitirme + geç eşitleme uzlaştırması + yeni tur isteği + otomatik yeni tur.
    await db.exec("reset role");
    // Tur dün biter: uzlaştırma yalnız dün ve sonrası biten turları işler (haftanın gününden bağımsız).
    const today = (await one("select (now() at time zone 'Europe/Istanbul')::date::text as day")).day;
    await query("update challenge_groups set round_start=$2::date-6, round_end=$2::date-1 where id=$1",[g,today]);
    await query("select * from challenge_finish_round_record($1,null,false)",[g]);
    // b'ye sonradan geç gelen adım eşitlemesi eklenir → reconcile sonuç ve kazananı günceller.
    await query("insert into daily_biometrics(user_id,log_date,steps,steps_manual) values ($1,$2::date-2,5000,false) on conflict(user_id,log_date) do update set steps=5000, steps_manual=false",[b,today]);
    const recCount = (await one("select challenge_reconcile_recent_rounds() as n")).n;
    assert.equal(Number(recCount),1);
    assert.equal((await one("select round_winner_id from challenge_groups where id=$1",[g])).round_winner_id,b);
    assert.equal((await one("select rank from challenge_week_results where group_id=$1 and round_no=1 and user_id=$2",[g,b])).rank,1);
    // Üye günde 1 kez istek atabilir; kurucu kendi atamaz.
    await assert.rejects(query("select * from challenge_request_rematch_record($1,$2)",[a,g]),/doğrudan/);
    const req = await one("select * from challenge_request_rematch_record($1,$2)",[b,g]);
    assert.equal(req.owner_id,a);
    await assert.rejects(query("select * from challenge_request_rematch_record($1,$2)",[b,g]),/zaten/);
    await login(b);
    assert.equal((await one("select * from challenge_my_group()")).rematch_requested_today,true);
    // Otomatik yeni tur (round_end < today ve auto_renew = true).
    await db.exec("reset role");
    const renewed = await one("select * from challenge_auto_renew_due()");
    assert.equal(renewed.group_id,g);
    assert.equal(renewed.round_no,2);
    const gAfter = await one("select round_status, rematch_requested_at from challenge_groups where id=$1",[g]);
    assert.equal(gAfter.round_status,"active");
    assert.equal(gAfter.rematch_requested_at,null);
    // Mevcut leave/podium testleri öncesi eski durumu geri yükle.
    await query("delete from challenge_week_results where group_id=$1 and round_no=1",[g]);
    await query("update challenge_groups set round_no=1, round_start=$2::date, round_end=$2::date+6, auto_renew=false where id=$1",[g,monday]);
    await login(b);
    await query("select challenge_leave($1)",[g]);
    assert.deepEqual(await podium(),[]);
    await login(a);
    assert.deepEqual((await podium()).map(r=>r.rank),[1,3]);
    if (process.argv.includes("--chrome")) {
      await query("select challenge_leave($1)",[g]);
      assert.deepEqual(await podium(),[]);
      await require("./fresh-flow.cjs")(query,g,code);
    }
    console.log("Fresh PostgreSQL · migrasyonlar, RLS, onay, tercihler, toplam, eşitlik ve kürsü geçti.");
  } finally { await db.close(); }
})().catch(e=>{console.error(e.message,e.where||e.stack);process.exitCode=1;});
