// Sadece Mücadele. Geçici oturum, sahte RPC, gerçek ağ ve paylaşım yok.
const {chromium} = require("playwright");
const fs = require("node:fs");
(async()=>{
  const browser = await chromium.launch({channel:"chrome"});
  try {
    const page = await browser.newPage({serviceWorkers:"block",reducedMotion:"reduce"});
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",route=>{
      const url = new URL(route.request().url()), file = url.pathname.slice(1);
      if (url.origin!=="https://local.test" || !/^(vendor\/)?[\w.-]+\.(js|css|html|svg|json)$/.test(file) || !fs.existsSync(file)) return route.abort();
      return route.fulfill({path:file});
    });
    await page.goto("https://local.test/index.html");
    await page.evaluate(async()=>{
      state.auth = {authenticated:true,userId:SCALE_EXPORT_OWNER_UID,accessToken:"test"};
      sb.auth.getUser = async()=>({data:{user:{id:SCALE_EXPORT_OWNER_UID}}});
      await VitalArcFresh.authenticate(state.auth);
      state.settings = {display_name:"Örnek Üye"};
      document.querySelector("#auth-gate-overlay").style.display="none";
      document.querySelector("#app-boot-splash")?.remove();
      window.openProfileTab("challenge");
      const start = getMondayOfWeekIso(getIstanbulTodayIso());
      window.fixture = {joined:false,win:true,eligible:true,entered:0,board:0};
      const f = window.fixture;
      const client = {rpc:async(name,p)=>{
        let data = [];
        if (name==="challenge_my_group" && f.joined) data=[{group_id:"g",name:"Deneme",consented:true,is_owner:true,invite_code:"VA-ABCD",member_count:3}];
        if (name==="challenge_preview") data=[{eligible:f.eligible,week_start:start,weekly_goal:70000,group_name:"Deneme",member_count:2,my_steps:100}];
        if (name==="challenge_enter") {
          if (!p.p_consent || p.p_action!=="join" || p.p_value!=="VA-ABCD") throw Error("Onay");
          f.entered++;
          f.joined=true;
          data=false;
        }
        if (name==="challenge_leaderboard") {
          f.board++;
          data=[0,1,2,3,4,5].map(i=>({member_ref:"r"+i,display_name:"Diğer"+i,device:"Saat",steps:100-i,
            is_me:i===0,week_start:start,week_end:shiftIsoDate(start,6)}));
        }
        if (name==="challenge_member_days") data=Array.from({length:7},(_,i)=>({day_date:shiftIsoDate(start,i),day_steps:i?0:100}));
        if (name==="challenge_podium") data=[1,2,3].map(rank=>({rank,steps:100,is_me:f.win && rank===1,display_name:"Diğer"+rank,week_start:shiftIsoDate(start,-14)}));
        return {data};
      }};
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
          const press = async action=>{
            const b=q('[data-ch-act="'+action+'"]');
            check(b,"Eksik düğme "+action);
            b.dispatchEvent(new MouseEvent("click",{bubbles:true}));
            await tick();
            check(document.documentElement.scrollWidth<=innerWidth,"Taşma "+action);
          };
          const f = window.fixture;
          Object.assign(f,{joined:false,win:true,eligible:false,board:0,entered:0});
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
          f.win=false;
          VitalArcChallenge.open();
          await tick();
          await press("result");
          check(!q("[data-ch-act=poster]"),"Kazanan erişimi");
        },theme);
      }
    }
    if (errors.length) throw Error(errors.join(", "));
    console.log("Fresh Mücadele · 6 görünüm geçti");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
