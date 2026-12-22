// Sadece Mücadele. Geçici oturum, sahte RPC, gerçek ağ ve paylaşım yok.
const {chromium} = require("playwright");
const fs = require("node:fs");
(async()=>{
  const browser = await chromium.launch({channel:"chrome"});
  try {
    const page = await browser.newPage({serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"Europe/Istanbul"});
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",route=>{
      const url = new URL(route.request().url()), file = url.pathname.slice(1);
      if (url.origin!=="https://local.test" || !/^(vendor\/)?[\w.-]+\.(js|css|html|svg|json|webp)$/.test(file) || !fs.existsSync(file)) return route.abort();
      return route.fulfill({path:file});
    });
    await page.goto("https://local.test/index.html");
    await page.evaluate(async()=>{
      state.auth = {authenticated:true,userId:SCALE_EXPORT_OWNER_UID,accessToken:"test"};
      sb.auth.getUser = async()=>({data:{user:{id:SCALE_EXPORT_OWNER_UID}}});
      await VitalArcFresh.authenticate(state.auth);
      if (!document.documentElement.hasAttribute("data-ufuk")) throw Error("Varsayılan Ufuk");
      document.querySelector('#fresh-picker [data-family="fresh"]').click();
      state.settings = {display_name:"Örnek Üye"};
      document.querySelector("#auth-gate-overlay").style.display="none";
      document.querySelector("#app-boot-splash")?.remove();
      window.openProfileTab("challenge");
      const start = getMondayOfWeekIso(getIstanbulTodayIso());
      window.fixture = {joined:false,win:true,eligible:true,entered:0,board:0,mode:"most_steps",ended:false,skipped:false,owner:true,starts:0,auto_renew:false,rematch_requested_today:false,round_status:null,rematchReqs:0,autoToggles:0};
      const f = window.fixture;
      const client = {
        rpc:async(name,p)=>{
          let data = [];
          if (name==="challenge_my_group" && f.joined) data=[{
            group_id:"g",name:"Deneme",consented:true,is_owner:f.owner,invite_code:"VA-ABCD",member_count:3,
            weekly_goal:70000,goal_changes_left:2,round_no:1,round_status:f.round_status || (f.ended?"ended":"active"),
            round_mode:f.mode,round_start:start,round_end:shiftIsoDate(start,6),is_ended:f.ended,is_skipped:f.skipped,
            auto_renew:f.auto_renew,rematch_requested_today:f.rematch_requested_today
          }];
          if (name==="challenge_preview") data=[{eligible:f.eligible,week_start:start,weekly_goal:70000,group_name:"Deneme",member_count:2,my_steps:100}];
          if (name==="challenge_enter") {
            if (!p.p_consent || !((p.p_action==="join" && p.p_value==="VA-ABCD") || (p.p_action==="create" && p.p_value==="Sabah yürüyüşleri"))) throw Error("Onay");
            f.entered++;
            f.joined=true;
            data=false;
          }
          if (name==="challenge_leaderboard") {
            f.board++;
            data=[0,1,2,3,4,5].map(i=>({member_ref:"r"+i,display_name:"Diğer"+i,device:"Saat",steps:f.steps?.[i] ?? 100-i,
              is_me:i===0,week_start:start,week_end:shiftIsoDate(start,6)}));
          }
          if (name==="challenge_member_days") data=Array.from({length:7},(_,i)=>({day_date:shiftIsoDate(start,i),day_steps:i?0:100}));
          if (name==="challenge_podium") data=[1,2,3].map(rank=>({rank,steps:100,is_me:f.win && rank===1,display_name:"Diğer"+rank,week_start:shiftIsoDate(start,-14)}));
          if (name==="challenge_set_round_skip") { f.skipped=!!p.p_skip; data=f.skipped; }
          if (name==="challenge_set_auto_renew") { f.autoToggles++; f.auto_renew=!!p.p_enabled; data=f.auto_renew; }
          return {data};
        },
        functions:{invoke:async(fn,{body})=>{
          if (fn==="garmin-coach-engine" && body?.action==="challengeStartRound") {
            if (body.duration_days!==3 || body.mode!=="first_to_goal" || body.goal!==30000) throw Error("Rövanş parametreleri");
            f.starts++;
            f.ended=false;
            f.round_status=null;
            f.mode=body.mode;
            return {data:{ok:true,round_no:2}};
          }
          if (fn==="garmin-coach-engine" && body?.action==="challengeRequestRematch") {
            f.rematchReqs++;
            f.rematch_requested_today=true;
            return {data:{ok:true}};
          }
          return {data:{ok:true}};
        }}
      };
      VitalArcChallenge.initForUser(state.auth,client);
    });
    for (const width of [320,390,430]) {
      await page.setViewportSize({width,height:844});
      for (const theme of ["classic","weather_sunny"]) {
        await page.evaluate(async t=>{
          document.documentElement.dataset.theme=t;
          const q = sel=>document.querySelector("#ch-root "+sel);
          const check = (v,msg)=>{if(!v) throw Error(msg);};
          const tick = ()=>new Promise(resolve=>setTimeout(resolve,0));
          const waitFor = async (fn,msg)=>{
            for(let i=0;i<30;i++){if(fn())return;await tick();}
            throw Error(msg);
          };
          const press = async action=>{
            const b=q('[data-ch-act="'+action+'"]');
            check(b,"Eksik düğme "+action);
            b.dispatchEvent(new MouseEvent("click",{bubbles:true}));
            await tick();
            check(document.documentElement.scrollWidth<=innerWidth,"Taşma "+action);
          };
          const f = window.fixture;
          // Pistteki etiketler listeyle aynı sırada ve başlangıç çizgisinin önünde olmalı.
          const checkOrder = msg => {
            const mid = q(".ch-track-mid"), len = mid.getTotalLength(), inv = mid.getScreenCTM().inverse();
            const at = [...document.querySelectorAll("#ch-root .ch-row")].map(row=>{
              const c = document.querySelector(`#ch-root .ch-dot[data-ref="${row.dataset.chRef}"] circle`);
              const pt = new DOMPoint(0,0).matrixTransform(c.getScreenCTM()).matrixTransform(inv);
              let best = 0, dist = Infinity;
              for (let d=0;d<len;d++) {
                const m = mid.getPointAtLength(d), h = Math.hypot(m.x-pt.x,m.y-pt.y);
                if (h<dist) { dist = h; best = d; }
              }
              return best;
            });
            check(at.length===6 && at.every((v,i)=>!i || v<at[i-1]),msg+" "+at.join());
          };
          Object.assign(f,{steps:null,joined:false,win:true,eligible:false,board:0,entered:0,mode:"most_steps",ended:false,skipped:false,owner:true,starts:0,auto_renew:false,rematch_requested_today:false,round_status:null,rematchReqs:0,autoToggles:0});
          VitalArcChallenge.open();
          await tick();
          q("#ch-new-name").value="Deneme";
          await press("setup");
          check(!q("#ch-consent"),"Saat koşulu");
          await press("cancel");
          f.eligible=true;
          q("#ch-join-code").value="abcd";
          await press("preview");
          check(!q("#ch-consent").checked && !f.board && !q(".fm-card").textContent.includes("Diğer"),"Gizli davet");
          await press("enter");
          check(!f.entered,"Boş onay");
          q("#ch-consent").click();
          await press("enter");
          check(f.entered===1 && f.board===1 && state.settings.notif_prefs.challenge===false,"Katılım ve tercih");
          const dots = [...document.querySelectorAll("#ch-root .ch-dot circle")].map(c=>c.getBoundingClientRect());
          check(dots.length===6 && dots.every((a,i)=>dots.slice(i+1).every(b=>Math.hypot(a.x-b.x,a.y-b.y)>a.width)),"Yakın pist işaretleri");
          checkOrder("Tur başında pist sırası");
          check(q(".ch-status-pill.is-live") && q(".ch-track-trail") && q(".ch-track-flag") && q(".ch-dot.is-lead"),"v452 aktif durum rozeti, pist izi, bayrak ve lider halkası");
          check(!q(".ch-legend"),"Pistte tekrarlı kişi listesi olmamalı");
          check(q(".fc-bar") && q(".fc-pill[data-ch-act=result]") && q(".fc-stats"),"Kompakt özet şeridi ve kürsü hap düğmesi");
          await press("days");
          check(document.querySelectorAll("#ch-root .ch-day").length===7,"Döküm");
          await press("group");
          check(!q("[data-notif-pref]").checked && q("[data-ch-act=kick]"),"Yönetim");
          await press("result");
          check(q(".fc-podium") && !q(".ch-track") && q("h2").textContent.includes("Son kayıtlı"),"Hafta");
          check(q(".fc-win").textContent==="Şampiyon sensin","Eski haftanın şampiyon başlığı");
          check(q(".fc-result .fc-podium") && q(".fc-result").scrollWidth<=q(".fc-result").clientWidth+1,"Kürsü kartı");
          await press("poster");
          check(!q("#fc-steps").checked,"Gizli adım");
          const before=q("canvas").toDataURL();
          q("#fc-steps").click();
          check(before!==q("canvas").toDataURL(),"Kart");
          check(!q(".ufuk-steps"),"Fresh içinde Ufuk adımları");
          document.querySelector('#fresh-picker [data-family="ufuk"]').click();
          const saved = state.biometrics;
          const monday = getMondayOfWeekIso(getIstanbulTodayIso());
          state.biometrics = [{log_date:shiftIsoDate(monday,-14),steps:0},{log_date:monday,steps:9000}];
          f.win=false;
          f.steps=[27800,25500,24400,24200,23500,21300];
          VitalArcChallenge.open();
          await waitFor(()=>q(".ch-steps")?.textContent.includes("27"),"Pist verisi");
          checkOrder("Tur ortasında pist sırası");
          check(q(".ufuk-ch-hero-track") && q(".ufuk-ch-prog"), "Horizon oval pist ve ilerleme bandı");
          check(document.documentElement.scrollWidth <= innerWidth, "Horizon oval pist taşma");
          await press("result");
          check(!q("[data-ch-act=poster]"),"Kazanan erişimi");
          const counts = [...document.querySelectorAll("#ch-root .ufuk-steps strong")].map(el=>el.textContent);
          check(counts.length===7 && counts[0]==="0" && counts.slice(1).every(v=>v==="—"),"Sonuç haftası ve eksik gün");
          const pick2 = q('[data-ch-act="podium_pick"][data-rank="2"]');
          check(pick2 && q(".ufuk-pod-detail"), "Horizon kürsü detayı");
          pick2.click();
          await waitFor(()=>q(".ufuk-pod-detail .ufuk-pod-medal.is-r2") && q('[data-ch-act="podium_pick"][data-rank="2"].is-picked'), "Horizon kürsü 2. sıra seçimi");
          // 114 · Başarı paylaşımı (Ufuk, kazanan)
          f.win = true;
          VitalArcChallenge.open();
          await tick();
          await press("result");
          await press("poster");
          const shareCard = q('[data-ufuk-prop="114"]');
          check(shareCard && shareCard.textContent.includes("Haftanın hedefi") && shareCard.textContent.includes("Kartta göster"), "114 paylaşım kartı");
          check(!q("#fc-steps").checked && q("#fc-goal").checked && q("#fc-week").checked, "114 varsayılan seçenekler");
          const beforeU = q("canvas").toDataURL();
          q("#fc-steps").click();
          check(beforeU !== q("canvas").toDataURL(), "114 adım canvas değişimi");
          const beforeGoal = q("canvas").toDataURL();
          q("#fc-goal").click();
          check(beforeGoal !== q("canvas").toDataURL(), "114 hedef canvas değişimi");
          for (const mode of ["weather_sunny", "classic"]) {
            document.documentElement.dataset.theme = mode;
            check(document.documentElement.scrollWidth <= innerWidth, "114 taşma " + mode);
          }
          state.biometrics = saved;
          document.querySelector('#fresh-picker [data-family="fresh"]').click();
          f.mode="first_to_goal";
          VitalArcChallenge.open();
          await waitFor(()=>q(".ch-track")?.textContent.includes("ADIM KALDI"),"Hedefe ilk modu");
          f.skipped=true;
          VitalArcChallenge.open();
          await waitFor(()=>q(".fc-skip-banner") && q('[data-ch-act="unskip"]'),"Pas geçme şeridi");
          f.skipped=false;
          f.ended=true;
          f.round_status="active";
          f.owner=false;
          VitalArcChallenge.open();
          await waitFor(()=>q(".fc-ended-card") && q(".fc-podium") && !q('[data-ch-act="rematch"]') && document.querySelector("#ch-root").textContent.includes("FİNAL SIRALAMASI"),"Biten tur üye görünümü");
          check(q(".ch-status-pill.is-ended") && q(".fc-crown"),"v452 biten tur rozeti ve taç");
          check(q(".fc-grace-note"),"v453 geç eşitleme penceresi notu");
          check(q('[data-ch-act="request_rematch"]'),"v453 üye yeni tur iste düğmesi");
          await press("request_rematch");
          check(f.rematchReqs===1 && q(".fc-rematch-req-btn").disabled && q(".fc-rematch-req-btn").textContent.includes("✓"),"v453 yeni tur isteği gönderildi durumu");
          f.round_status=null;
          const firstRow = q(".ch-list .ch-row");
          check(firstRow && firstRow.textContent.includes("🥇") && firstRow.textContent.includes("🏆 1") && firstRow.textContent.includes("/gün") && firstRow.textContent.includes("%"),"v452 biten tur kupa tutarlılığı ve günlük ortalama");
          check(document.documentElement.scrollWidth<=innerWidth,"Biten tur taşma");
          f.owner=true;
          VitalArcChallenge.open();
          await waitFor(()=>q('[data-ch-act="rematch"]'),"Kurucu rövanş düğmesi");
          await press("group");
          const autoSw = q("#ch-auto-renew");
          check(autoSw && !autoSw.checked,"v453 otomatik yeni tur anahtarı");
          autoSw.click();
          await waitFor(()=>f.autoToggles===1 && f.auto_renew,"v453 otomatik yeni tur açma");
          await press("group");
          await press("rematch");
          q("#ch-rematch-days").value="3";
          q("#ch-rematch-days").dispatchEvent(new Event("change",{bubbles:true}));
          check(q("#ch-rematch-goal").value==="30000","Rövanş 3 gün hedef önerisi");
          q("#ch-rematch-mode").value="first_to_goal";
          await press("start_round");
          await waitFor(()=>f.starts===1 && !f.ended && q(".ch-track"),"Rövanş başlatma");
          check(document.documentElement.scrollWidth<=innerWidth,"Rövanş sonrası taşma");
          Object.assign(f,{joined:false,win:true,eligible:true,board:0,entered:0,mode:"most_steps",ended:false,skipped:false,owner:true,starts:0});
          document.querySelector('#fresh-picker [data-family="ufuk"]').click();
          VitalArcChallenge.open();
          await tick();
          q("#ch-join-code").value="abcd";
          await press("preview");
          check(q('[data-ufuk-ch="invite"]') && q(".ufuk-ch-hero").textContent.includes("70.000 adım") && q(".ufuk-ch-banner").textContent.includes("Katılım öncesi"),"Ufuk 58 Davet");
          check(!q(".fm-card").textContent.includes("Diğer"),"Ufuk 58 gizli üye adları");
          const accs = document.querySelectorAll("#ch-root .ufuk-ch-acc");
          check(accs.length===2 && accs[0].textContent.includes("Paylaşılan veriler") && accs[1].textContent.includes("Geçerli kaynaklar"),"Ufuk 58 açılır kartlar");
          check(q("#ch-entry-notif") && q('[data-ch-act="enter"]').disabled,"Ufuk 58 onay kilidi");
          check(document.documentElement.scrollWidth<=innerWidth,"Ufuk 58 taşma");
          await press("cancel");
          check(q("#ch-new-name"),"Ufuk 58 vazgeç dönüşü");
          q("#ch-new-name").value="";
          await press("setup");
          check(q('[data-ufuk-ch="create"]') && q("#ch-create-name") && q(".ufuk-ch-flow").textContent.includes("70.000 adım") && q(".ufuk-ch-flow").textContent.includes("Pazartesi") && q("#ch-entry-notif") && q(".ufuk-ch-banner").textContent.includes("Davet"),"Ufuk 59 Grup oluştur");
          check(document.documentElement.scrollWidth<=innerWidth,"Ufuk 59 taşma");
          q("#ch-consent").click();
          await press("enter");
          check(f.entered===0,"Ufuk 59 boş ad engeli");
          q("#ch-create-name").value="Sabah yürüyüşleri";
          await press("enter");
          await waitFor(()=>f.entered===1 && q(".ch-track"),"Ufuk 59 grup kurma");
          f.joined=false;
          f.eligible=false;
          VitalArcChallenge.open();
          await tick();
          await press("setup");
          check(q(".ufuk-ch-warn") && !q("#ch-consent"),"Ufuk 59 saat koşulu");
          await press("cancel");
          document.querySelector('#fresh-picker [data-family="fresh"]').click();
        },theme);
      }
    }
    if (errors.length) throw Error(errors.join(", "));
    console.log("Fresh Mücadele · 6 görünüm geçti");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
