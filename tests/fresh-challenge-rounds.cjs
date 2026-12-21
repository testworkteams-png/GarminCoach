// Mücadele Model A motor testi: süre dolunca bitiş, hedefe ilk ulaşmada bitiş, aktif turda geçilme uyarısı.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { stripTypeScriptTypes } = require("node:module");

const engine = fs.readFileSync("supabase/functions/garmin-coach-engine/index.ts", "utf8");
const startIdx = engine.indexOf("function challengeIstNow(");
const endIdx = engine.indexOf("const TIER_RANK");
if (startIdx < 0 || endIdx < startIdx) throw Error("challengeTick bloğu bulunamadı");

const jsCode = stripTypeScriptTypes(engine.slice(startIdx, endIdx)) + "\nreturn { challengeIstNow, challengeTick };";
const buildTick = (sendUserNotification) => new Function("sendUserNotification", jsCode)(sendUserNotification);

(async () => {
  const istNow = buildTick(async () => {}).challengeIstNow();
  const yesterday = istNow.shift(istNow.today, -1);
  const tomorrow = istNow.shift(istNow.today, 1);

  // 1) Süresi dolmuş + hedefe ilk ulaşmış + aktif grupların aynı tick içinde işlenmesi
  const sent = [];
  const finishedGroups = [];
  const rankUpdates = [];
  const notifInserts = [];
  const deferredRows = [];
  const notifUpdates = [];
  let reconcileCalls = 0;
  let renewCalls = 0;
  const { challengeTick } = buildTick(async (_sb, uid, payload, existing) => {
    sent.push({ uid, ...payload, existing });
  });

  const board = [
    // Grup 1: Süresi dolmuş (yesterday)
    { group_id: "g_exp", group_name: "Eski Tur", round_no: 1, round_mode: "most_steps", round_start: istNow.shift(yesterday, -6), round_end: yesterday, weekly_goal: 70000, user_id: "u1", first_name: "Ali", steps: 50000, joined_at: "2026-12-01T00:00:00Z", is_first_group: true },
    { group_id: "g_exp", group_name: "Eski Tur", round_no: 1, round_mode: "most_steps", round_start: istNow.shift(yesterday, -6), round_end: yesterday, weekly_goal: 70000, user_id: "u2", first_name: "Veli", steps: 42000, joined_at: "2026-12-01T01:00:00Z", is_first_group: true },
    // Grup 2: Hedefe ilk ulaşan (süre bitmeden lider hedefi geçmiş)
    { group_id: "g_goal", group_name: "Sprint", round_no: 2, round_mode: "first_to_goal", round_start: istNow.today, round_end: tomorrow, weekly_goal: 30000, user_id: "u3", first_name: "Ceren", steps: 30500, joined_at: "2026-12-01T00:00:00Z", is_first_group: true },
    { group_id: "g_goal", group_name: "Sprint", round_no: 2, round_mode: "first_to_goal", round_start: istNow.today, round_end: tomorrow, weekly_goal: 30000, user_id: "u4", first_name: "Deniz", steps: 21000, joined_at: "2026-12-01T01:00:00Z", is_first_group: true },
    // Grup 3: Aktif tur (u6 u5'i geçmiş)
    { group_id: "g_act", group_name: "Aktif", round_no: 1, round_mode: "most_steps", round_start: istNow.today, round_end: tomorrow, weekly_goal: 70000, user_id: "u6", first_name: "Eray", steps: 9000, joined_at: "2026-12-01T01:00:00Z", is_first_group: true },
    { group_id: "g_act", group_name: "Aktif", round_no: 1, round_mode: "most_steps", round_start: istNow.today, round_end: tomorrow, weekly_goal: 70000, user_id: "u5", first_name: "Onur", steps: 8000, joined_at: "2026-12-01T00:00:00Z", is_first_group: true },
  ];

  const supabase = {
    rpc: async (fn, params) => {
      if (fn === "challenge_active_board") return { data: board, error: null };
      if (fn === "challenge_finish_round_record") {
        finishedGroups.push(params.p_group);
        if (params.p_group === "g_exp") {
          return {
            data: [
              { user_id: "u1", rank: 1, steps: 50000, first_name: "Ali", group_name: "Eski Tur", winner_name: "Ali", winner_steps: 50000, round_no: 1, round_start: istNow.shift(yesterday, -6), round_end: yesterday, round_mode: "most_steps", is_first_group: true, total_players: 2 },
              { user_id: "u2", rank: 2, steps: 42000, first_name: "Veli", group_name: "Eski Tur", winner_name: "Ali", winner_steps: 50000, round_no: 1, round_start: istNow.shift(yesterday, -6), round_end: yesterday, round_mode: "most_steps", is_first_group: true, total_players: 2 },
            ],
            error: null,
          };
        }
        return {
          data: [
            { user_id: "u3", rank: 1, steps: 30500, first_name: "Ceren", group_name: "Sprint", winner_name: "Ceren", winner_steps: 30500, round_no: 2, round_start: istNow.today, round_end: tomorrow, round_mode: "first_to_goal", is_first_group: true, total_players: 2 },
            { user_id: "u4", rank: 2, steps: 21000, first_name: "Deniz", group_name: "Sprint", winner_name: "Ceren", winner_steps: 30500, round_no: 2, round_start: istNow.today, round_end: tomorrow, round_mode: "first_to_goal", is_first_group: true, total_players: 2 },
          ],
          error: null,
        };
      }
      if (fn === "challenge_reconcile_recent_rounds") {
        reconcileCalls++;
        return { data: 1, error: null };
      }
      if (fn === "challenge_auto_renew_due") {
        renewCalls++;
        return {
          data: [{ group_id: "g_auto", group_name: "Otomatik", round_no: 2, round_start: istNow.today, round_end: istNow.shift(istNow.today, 6), round_mode: "most_steps", goal_steps: 70000, duration_days: 7, notify_users: ["u1", "u2"] }],
          error: null,
        };
      }
      throw Error("Beklenmeyen rpc: " + fn);
    },
    from: (table) => {
      if (table === "challenge_members") {
        const memRows = [
          { group_id: "g_act", user_id: "u5", last_rank: 1, overtake_notified_on: null },
          { group_id: "g_act", user_id: "u6", last_rank: 2, overtake_notified_on: null },
        ];
        return {
          select: () => Promise.resolve({ data: memRows, error: null }),
          update: (patch) => {
            let gid = "", uid = "";
            const q = {
              eq(col, val) {
                if (col === "group_id") gid = val;
                if (col === "user_id") uid = val;
                return q;
              },
              then(res) {
                rankUpdates.push({ gid, uid, patch });
                return Promise.resolve({ error: null }).then(res);
              },
            };
            return q;
          },
        };
      }
      if (table === "notifications") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          contains: () => chain,
          is: () => chain,
          gte: () => chain,
          order: () => Promise.resolve({ data: deferredRows.splice(0), error: null }),
          limit: () => Promise.resolve({ data: notifInserts, error: null }),
          update: (patch) => {
            const q = { eq: () => q, then: (res) => { notifUpdates.push(patch); return Promise.resolve({ error: null }).then(res); } };
            return q;
          },
        };
        return chain;
      }
      throw Error("Beklenmeyen tablo: " + table);
    },
  };

  const out = await challengeTick(supabase, { force: "overtake", hour: 10, isMonday: false });
  assert.deepEqual(finishedGroups.sort(), ["g_exp", "g_goal"]);
  assert.equal(out.weekly, 4);
  assert.equal(out.overtake, 1);
  assert.equal(out.reconciled, 1);
  assert.equal(reconcileCalls, 1);
  assert.equal(renewCalls, 0);
  assert(sent.every((s) => !s.body.includes("Yeni hafta başladı")), "Biten mücadelede 'Yeni hafta başladı' mesajı olmamalı");
  const goalWin = sent.find((s) => s.uid === "u3");
  assert(goalWin && goalWin.body.includes("Hedefe ilk ulaşan sensin"), "Hedefe ilk ulaşma mesajı");
  const overtake = sent.find((s) => s.uid === "u5");
  assert(overtake && overtake.payload.kind === "challenge_overtake", "Aktif grupta geçilme uyarısı");
  assert(!rankUpdates.some((u) => u.gid === "g_exp" || u.gid === "g_goal"), "Biten gruplarda last_rank güncellenmemeli");

  // 2) Geç eşitleme penceresi: Pazartesi 03:00'de dün biten most_steps turu ertelenir; 09:00'da bitirilir + otomatik yenileme çalışır.
  finishedGroups.length = 0;
  sent.length = 0;
  const graceOut = await challengeTick(supabase, { hour: 3, isMonday: true });
  assert.equal(graceOut.grace_deferred, 1);
  assert.deepEqual(finishedGroups, ["g_goal"], "Hedefe ilk ulaşan grace penceresini beklemez");
  assert.equal(renewCalls, 0, "09:00 öncesi otomatik yenileme çalışmamalı");

  finishedGroups.length = 0;
  sent.length = 0;
  const monOut = await challengeTick(supabase, { hour: 9, isMonday: true });
  assert.equal(monOut.grace_deferred, 0);
  assert.deepEqual(finishedGroups.sort(), ["g_exp", "g_goal"]);
  assert.equal(monOut.renewed, 1);
  assert.equal(renewCalls, 1);
  const autoMsgs = sent.filter((s) => s.payload?.kind === "challenge_round_start" && s.payload?.auto === true);
  assert.equal(autoMsgs.length, 2, "Otomatik yeni turda tüm üyelere bildirim gitmeli");

  // 3) Sessiz saatte ertelenen bildirimler: gece tick'inde gitmez; 09–22 arası kişi başı tek push gider, işaret temizlenir.
  sent.length = 0;
  deferredRows.push(
    { id: 11, user_id: "u7", title: "Ali yeni mücadele başlattı", body: "b1", payload: { kind: "challenge_round_start", push_deferred: true }, report_date: istNow.today },
    { id: 10, user_id: "u7", title: "Eski Tur: mücadele bitti", body: "b0", payload: { kind: "challenge_round_end", push_deferred: true }, report_date: yesterday },
    { id: 12, user_id: "u8", title: "Ali yeni mücadele başlattı", body: "b1", payload: { kind: "challenge_round_start", push_deferred: true }, report_date: istNow.today },
  );
  const nightOut = await challengeTick(supabase, { hour: 3, isMonday: false });
  assert.equal(nightOut.morning_pushes, 0, "Gece ertelenmiş push gönderilmemeli");
  assert.equal(deferredRows.length, 3, "Gece ertelenmiş kayıtlar okunmamalı");
  notifUpdates.length = 0;
  sent.length = 0;
  const morningOut = await challengeTick(supabase, { hour: 9, isMonday: false });
  assert.equal(morningOut.morning_pushes, 2, "Kişi başı tek sabah push'u");
  const morning = sent.filter((s) => s.existing);
  assert.equal(morning.length, 2);
  const u7 = morning.find((s) => s.uid === "u7");
  assert.equal(u7.existing.id, 11, "En yeni kayıt üzerinden gönderilir");
  assert.equal(u7.push?.title, "🏁 Gece mücadelede 2 gelişme", "Birden çok kayıt özetlenir");
  assert.equal(morning.find((s) => s.uid === "u8").push, undefined, "Tek kayıtta kendi metni gider");
  assert.equal(notifUpdates.length, 3);
  assert(notifUpdates.every((u) => !("push_deferred" in u.payload)), "Erteleme işareti temizlenmeli");

  console.log("Mücadele Model A + Adım 2 motor testleri geçti.");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
