const assert = require("node:assert/strict");

// Nabız, uyku ve tansiyon grafiklerinin yatay hali. Örnek veri ve gerçek dokunma olayları kullanılır.
// Dik telefonda içerik yan döner: grafikte soldan sağa gezinmek ekranda aşağı sürüklemektir.
module.exports = async (page, owner) => {
  await page.reload();
  assert.ok(await owner());
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:true});
  await page.setViewportSize({width:384,height:640});
  await page.evaluate(() => {
    const today = getIstanbulTodayIso(), pad = n=>String(n).padStart(2,"0");
    const cap = window.Capacitor;
    window.Capacitor = {Plugins:{App:{addListener(name,run){ if (name==="backButton") window.testBack = run; }}}};
    initCapacitorBackButton();
    window.Capacitor = cap;
    state.settings = {...state.settings,device_brand:"garmin",base_rhr:50};
    VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
    // i gün önce: gece 400+i dakika, dinlenik nabız 50+i, büyük tansiyon 140-i. Gün içi nabız yarım saatte bir artar.
    window.testRows = (days,{skip=[],bare=[],hr=true}={})=>Array.from({length:days},(_,i)=>{
      const stage = seconds=>bare.includes(i) ? null : seconds;
      return {log_date:shiftIsoDate(today,-i),rhr:50+i,min_hr:44,max_hr:150,sleep_score:80,sleep_seconds:(400+i)*60,awake_seconds:600,
        deep_sleep_seconds:stage(5400),rem_sleep_seconds:stage(6000),light_sleep_seconds:stage((400+i)*60-11400),
        raw_payload:{telemetry_extra:{intraday_hr:hr ? Array.from({length:48},(_,k)=>({time:pad(k>>1)+(k%2 ? ":30" : ":00"),hr:50+k})) : [],
          sleep_insights:{sleep_start_gmt:shiftIsoDate(today,-i-1)+"T23:30:00+03:00",sleep_end_gmt:shiftIsoDate(today,-i)+"T07:00:00+03:00"}}}};
    }).filter((row,i)=>!skip.includes(i));
    window.testBp = count=>Array.from({length:count},(_,i)=>({id:"w"+i,measured_at:shiftIsoDate(today,-i)+"T09:00:00+03:00",
      systolic:140-i,diastolic:80-i,pulse_bpm:60+i,source:"health_connect",origin_app:"com.omronhealthcare.omronconnect"}));
    state.biometrics = testRows(44,{skip:[12],bare:[22]});
    VitalArcCardio.setData(testBp(10),[]);
  });

  const day = ago=>page.evaluate(n=>shiftIsoDate(getIstanbulTodayIso(),-n).split("-").reverse().join("."),ago);
  const length = minutes=>Math.floor(minutes/60)+" sa"+(minutes%60 ? " "+minutes%60+" dk" : "");
  const until = run=>page.waitForFunction(run,null,{timeout:2000}).catch(()=>{});  // süre dolarsa asıl denetim söyler
  const sheets = {sleep:"#measure-detail",hr:"#measure-detail",hr_live:"#measure-detail",bp:"#cardio-detail"};
  const close = async()=>{
    await page.evaluate(()=>document.querySelectorAll("dialog[open]").forEach(d=>d.close()));
    await until(()=>!document.querySelector(".va-wide"));
  };
  const show = async key=>(await close(),page.evaluate(([key,sheet])=>{
    if (key==="bp") VitalArcCardio.openDetail("bp"); else openMeasureDetail(key);
    const box = document.querySelector(sheet);
    if (key==="sleep" || key==="hr") box.querySelector('[data-period="30"]').click();
    [...box.querySelectorAll(".va-wide-btn")].find(b=>b.offsetWidth).scrollIntoView({block:"center"});
    window.testHome = [...box.querySelectorAll("*")];
    return {top:box.scrollTop,height:box.scrollHeight};
  },[key,sheets[key]]));
  const place = key=>page.evaluate(sheet=>{
    const box = document.querySelector(sheet);
    return {top:box.scrollTop,height:box.scrollHeight};
  },sheets[key]);
  const flip = key=>page.evaluate(sheet=>[...document.querySelectorAll(sheet+" .va-wide-btn")].find(b=>b.offsetWidth).click(),sheets[key]);
  const wide = ()=>page.evaluate(()=>{
    const box = document.querySelector(".va-wide"), chart = box && Chart.getChart(box.querySelector("canvas"));
    if (!chart) return null;
    const [when,value,more] = [...box.querySelectorAll(".va-wide-read > *")].map(e=>e.textContent), wrap = chart.canvas.parentNode;
    return {when,value,more,fits:chart.width===wrap.clientWidth && Math.abs(chart.height-wrap.clientHeight)<=1,long:chart.width>chart.height*1.5};
  });
  // Grafiğin içindeki bir payın ekrandaki yeri ve o noktaya en yakın öğe.
  const spot = share=>page.evaluate(share=>{
    const canvas = document.querySelector(".va-wide canvas"), chart = Chart.getChart(canvas), r = canvas.getBoundingClientRect(), a = chart.chartArea;
    const at = a.left+(a.right-a.left)*share, xs = chart.getDatasetMeta(0).data.map(e=>e.x);
    return {x:r.right-(a.top+a.bottom)/2,y:r.top+at,index:xs.reduce((best,x,i)=>Math.abs(x-at)<Math.abs(xs[best]-at) ? i : best,0)};
  },share);
  const touch = (type,p)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:p ? [{x:p.x,y:p.y}] : []});
  const back = ()=>page.evaluate(()=>window.testBack());

  // Seçilen değer, dokunulan yerdeki öğenin değeridir.
  const expected = {
    sleep:async index=>[await day(29-index),29-index===12 ? "Kayıt yok" : length(400+29-index)],
    hr_live:async index=>[await day(0)+" · "+String(index>>1).padStart(2,"0")+(index%2 ? ":30" : ":00"),50+index+" bpm"],
    hr:async index=>[await day(29-index),29-index===12 ? "Kayıt yok" : 50+29-index+" bpm"],
    bp:async index=>[(await day(9-index)).slice(0,5)+" 09:00",(131+index)+"/"+(71+index)+" mmHg"]
  };
  const last = {sleep:29,hr_live:47,hr:29,bp:9}, font = await page.evaluate(()=>Chart.defaults.font.size);
  for (const key of ["sleep","hr_live","hr","bp"]) {
    const before = await show(key);
    await flip(key);
    const read = async (index,note)=>{
      const [when,value] = await expected[key](index), now = await wide();
      assert.deepEqual(now && [now.when,now.value,now.fits,now.long],[when,value,true,true],key+" "+note);
    };
    await read(last[key],"en yeni değerle ve ekranı dolduran ölçüyle açılır");
    assert.deepEqual(await place(key),before,key+" açılırken arkadaki sayfa oynamaz");

    await touch("touchStart",await spot(.1));
    await read((await spot(.1)).index,"dokunur dokunmaz seçer");
    for (const share of [.25,.75]) {
      const at = await spot(share);
      await touch("touchMove",at);
      await read(at.index,"%"+share*100+" noktası");
    }
    assert.equal(await page.evaluate(()=>document.querySelector("#ptr-indicator")?.classList.contains("ptr-ready") || false),false,key+" sayfayı yenilemez");
    const at = await spot(.75);
    await touch("touchEnd");
    if (key==="hr_live") await page.waitForTimeout(1700);  // dik grafikteki balon 1,5 saniyede kapanır
    await read(at.index,"parmak kalkınca seçim kalır");

    await back();
    await until(()=>!document.querySelector(".va-wide"));
    assert.deepEqual(await page.evaluate(sheet=>{
      const box = document.querySelector(sheet), all = [...box.querySelectorAll("*")], drawn = [...box.querySelectorAll("canvas")].filter(c=>c.offsetWidth).map(c=>Chart.getChart(c));
      const kept = window.testHome.filter(e=>e.isConnected && e.matches(".va-wide-btn,.chart-wrap,.mp-head,#measure-period,.bp-range-chips"));
      return {open:box.open,order:kept.every((e,i)=>!i || kept[i-1].compareDocumentPosition(e)&4),spare:all.filter(e=>e.matches(".va-wide-read")).length,
        upright:drawn.every(c=>c.width<=384 && !c.$vaWide),focus:document.activeElement.className,label:document.activeElement.getAttribute("aria-label")};
    },sheets[key]),{open:true,order:true,spare:0,upright:true,focus:"va-wide-btn",label:"Grafiği yatay aç"},key+" geri tuşu yalnız yatay görünümü kapatır");
    assert.deepEqual(await place(key),before,key+" kapanınca sayfa kaldığı yerde");
    await back();
    assert.equal(await page.evaluate(sheet=>document.querySelector(sheet).open,sheets[key]),false,key+" ikinci geri sayfayı kapatır");
  }
  assert.deepEqual(await page.evaluate(()=>[Chart.defaults.font.size,Chart.getChart("labBpChart").options.font.size]),[font,font],"yatay yazı boyu öteki grafiklere geçmez");

  // Yatayken seçenek değiştirmek yatay ölçüyü korur, başlık yeni grafiğin son değerini gösterir.
  for (const [key,chip,value] of [["hr_live",'[data-period="7"]',"44–150 bpm"],["hr",'[data-period="day"]',"97 bpm"],["bp",'[data-bp-range="30"]',"140/80 mmHg"]]) {
    await show(key);
    await flip(key);
    await page.evaluate(chip=>document.querySelector(".va-wide "+chip).click(),chip);
    const now = await wide();
    assert.deepEqual([now.value,now.fits,now.long],[value,true,true],key+" yatayken seçenek");
  }

  // Yatay başlıktan aşağı sürüklemek alttaki sayfayı kapatmaz. Kaydırarak kapatma yalnız hareket açıkken çalışır.
  await page.emulateMedia({reducedMotion:"no-preference"});
  for (const key of ["sleep","bp"]) {
    await show(key);
    await flip(key);
    const from = await page.evaluate(()=>{ const r = document.querySelector(".va-wide-read").getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+20}; });
    await touch("touchStart",from);
    for (let k=1; k<=10; k++) await touch("touchMove",{x:from.x,y:from.y+k*30});
    await touch("touchEnd");
    await page.waitForTimeout(400);
    assert.deepEqual(await page.evaluate(sheet=>[Boolean(document.querySelector(".va-wide")?.open),document.querySelector(sheet).open,document.querySelector(sheet).style.transform],sheets[key]),[true,true,""],key+" başlıktan sürükleme");
  }
  await page.emulateMedia({reducedMotion:"reduce"});

  // Uyku: ölçümü olmayan gece boş kalır, evresi olmayan gece tek parça çizilir, baştaki boş tarihler atılır.
  await show("sleep");
  await flip("sleep");
  const nights = ()=>page.evaluate(()=>{
    const chart = Chart.getChart("measureChart"), [title,range] = [...document.querySelector(".va-wide .mp-head").children].map(e=>e.textContent.replace(/\u00a0/g," "));
    return {title,range,parts:chart.data.datasets.map(d=>d.label),
      hours:chart.data.labels.map((_,i)=>Math.round(chart.data.datasets.filter(d=>d.stack).reduce((t,d)=>t+d.data[i],0)*60))};
  });
  const full = await nights();
  assert.equal(full.title,"Son 30 gece");
  assert.deepEqual(full.parts,["Derin","REM","Hafif","Evresi yok","Hedef 7 sa 30 dk"]);
  assert.deepEqual(full.hours,Array.from({length:30},(_,i)=>29-i===12 ? 0 : 429-i),"her sütun o gecenin toplam uykusudur");
  assert.equal(full.range,(await day(29)).slice(0,5)+" – "+(await day(0)).slice(0,5)+" · ort. "+length(Math.round((Array.from({length:30},(_,i)=>400+i).reduce((a,b)=>a+b)-412)/29)));
  const pick = index=>page.evaluate(index=>{
    const canvas = document.querySelector(".va-wide canvas"), r = canvas.getBoundingClientRect(), chart = Chart.getChart(canvas);
    return {x:r.right-(chart.chartArea.top+chart.chartArea.bottom)/2,y:r.top+chart.getDatasetMeta(0).data[index].x};
  },index);
  const line = async index=>{ await touch("touchStart",await pick(index)); await touch("touchEnd"); return (await wide()).more.replace(/\u00a0/g," "); };
  assert.equal(await line(29),"Puan 80 · 23:30 – 07:00\nDerin 1 sa 30 dk · REM 1 sa 40 dk · Hafif 3 sa 30 dk · Uyanık 10 dk");
  assert.equal(await line(7),"Puan 80 · 23:30 – 07:00\nUyanık 10 dk","evresi olmayan gece");
  assert.equal(await line(17),"","ölçümü olmayan gece");
  const sleep = async run=>{
    await close();
    await page.evaluate(run);
    return page.evaluate(()=>{
      openMeasureDetail("sleep");
      document.querySelector('#measure-period [data-period="30"]').click();
      return document.querySelector("#measure-chart .va-wide-btn").offsetWidth>0;
    });
  };
  assert.equal(await sleep(()=>{ state.biometrics = testRows(14); }),true);
  await flip("sleep");
  assert.deepEqual([(await nights()).title,(await nights()).parts],["Son 14 gece",["Derin","REM","Hafif","Hedef 7 sa 30 dk"]]);
  assert.equal(await sleep(()=>{ state.biometrics = testRows(5,{skip:[1,2,3]}); }),true);
  await flip("sleep");
  assert.deepEqual([(await nights()).title,(await nights()).hours],["Son 5 gece",[404,0,0,0,400]]);
  assert.equal(await sleep(()=>{ state.biometrics = testRows(1); }),false,"tek gecenin yatay grafiği yoktur");
  await close();
  await page.evaluate(()=>{
    state.biometrics = testRows(44);
    openMeasureDetail("sleep",shiftIsoDate(getIstanbulTodayIso(),-10));
    document.querySelector('#measure-period [data-period="30"]').click();
  });
  await flip("sleep");
  assert.deepEqual([(await nights()).title,(await nights()).hours[29],(await wide()).when],["Son 30 gece",410,await day(10)],"geçmiş gecede aralık o gecede biter");

  // Nabız: gün içi ölçümü olmayan gün 7 günlük grafikle açılır.
  await page.evaluate(()=>{ state.biometrics = testRows(14,{hr:false}); });
  await show("hr_live");
  await flip("hr_live");
  assert.deepEqual([(await wide()).value,await page.evaluate(()=>Chart.getChart("measureChart").data.labels.length)],["44–150 bpm",7]);

  // Nabız: 2 dakikalık gün. Her ölçüm kendi saatindedir; 45 dakikalık boşlukta çizgi kesilir, tek boş dilimde kesilmez.
  const beat = slot=>slot===533 ? 150 : 50+slot%40;
  const fine = async (count,start = 0)=>{
    await close();
    await page.evaluate(hr_2min=>{
      state.biometrics = testRows(14);
      Object.assign(state.biometrics[0].raw_payload.telemetry_extra,{intraday_hr:[],hr_2min});
    },Array.from({length:count},(_,i)=>i<start || i===200 || (i>=345 && i<368) ? null : beat(i)));
    await show("hr_live");
    await flip("hr_live");
    return page.evaluate(()=>{
      const chart = Chart.getChart("measureChart");
      return {points:chart.data.datasets[0].data.length,lines:chart.getDatasetMeta(0).dataset.segments.length,hours:chart.scales.x.ticks.map(t=>t.label).join(" ")};
    });
  };
  assert.deepEqual(await fine(1),{points:1,lines:1,hours:"00:00 00:15"});
  assert.equal(await page.evaluate(()=>Chart.getChart("measureChart").data.datasets[0].pointRadius),1,"tek ölçümün noktası çizilir");
  assert.deepEqual(await fine(443,440),{points:3,lines:1,hours:"14:30 14:45"});
  assert.deepEqual(await fine(44),{points:44,lines:1,hours:"00:00 00:15 00:30 00:45 01:00 01:15 01:30"});
  assert.deepEqual(await fine(720),{points:696,lines:2,hours:"00:00 02:00 04:00 06:00 08:00 10:00 12:00 14:00 16:00 18:00 20:00 22:00 24:00"});
  // Dik görünümde saatler düz yazılır; üç haneli nabız ekseni yeri daraltır. İkinci gün yurt dışında, İstanbul saatiyle 01.00'den ertesi 00.58'e.
  const upright = async()=>{
    await close();
    await show("hr_live");
    return page.evaluate(()=>{
      const axis = Chart.getChart("measureChart").scales.x;
      return [axis.ticks.map(t=>t.label).join(" "),axis.labelRotation];
    });
  };
  await fine(535);
  assert.deepEqual(await upright(),["00:00 03:00 06:00 09:00 12:00 15:00 18:00",0],"17.48'de biten gün");
  await page.evaluate(()=>{
    const hour = n=>String(n%24).padStart(2,"0");
    state.biometrics[0].raw_payload.telemetry_extra = {intraday_hr:[...Array.from({length:24},(_,i)=>({time:hour(i+1)+":00",hr:60+i*3})),{time:"00:58",hr:70}]};
  });
  assert.deepEqual(await upright(),["00:00 04:00 08:00 12:00 16:00 20:00 24:00 04:00",0],"yurt dışında tam gün");
  await fine(720);
  const moment = minute=>page.evaluate(minute=>{
    const canvas = document.querySelector(".va-wide canvas"), r = canvas.getBoundingClientRect(), chart = Chart.getChart(canvas);
    return {x:r.right-(chart.chartArea.top+chart.chartArea.bottom)/2,y:r.top+chart.scales.x.getPixelForValue(minute)};
  },minute);
  const heard = async()=>{ const {when,value} = await wide(); return when.split(" · ")[1]+" "+value; };
  assert.equal(await heard(),"23:58 89 bpm","en yeni ölçüm seçili açılır");
  // Bir ölçüm 1 pikselden dardır, yanındaki seçilebilir; saat ile değer yine aynı ölçümündür. Boşlukta en yakın ölçüm seçilir.
  for (const [minute,nearest] of [[1066,1066],[402,402],[700,688],[734,736]]) {
    await touch("touchStart",await moment(minute));
    await touch("touchEnd");
    const text = await heard(), at = Number(text.slice(0,2))*60+Number(text.slice(3,5));
    assert.ok(Math.abs(at-nearest)<=2 && text.endsWith(" "+beat(at/2)+" bpm"),"dokunulan dakika "+minute+", okunan "+text);
  }
  // Baştan sona kaydırma sık eğride her ölçümde titremez, 120 noktaya kadar olan grafikte her noktada titrer.
  const drag = async (from,to,moves)=>{
    await page.evaluate(()=>{ window.testTaps = 0; window.testTap = window.triggerHapticTap; window.triggerHapticTap = ()=>{ testTaps++; }; });
    await touch("touchStart",from);
    for (let i=1; i<=moves; i++) await touch("touchMove",{x:from.x,y:from.y+(to.y-from.y)*i/moves});
    await touch("touchEnd");
    return page.evaluate(()=>{ window.triggerHapticTap = testTap; return testTaps; });
  };
  const taps = await drag(await moment(0),await moment(1438),60);
  assert.ok(taps>=40 && taps<=48,"titreşim "+taps);
  await page.locator('.va-wide [data-period="30"]').click();
  assert.equal(await drag(await pick(0),await pick(13),26),13);
  await close();
  await show("hr_live");
  assert.deepEqual(await page.evaluate(()=>{
    const chart = Chart.getChart("measureChart");
    vaScrubPick(chart,chart.scales.x.getPixelForValue(1066),chart.chartArea.top);
    chart.update("none");
    return [chart.tooltip.title[0],chart.tooltip.body[0].lines[0]];
  }),["17:46","Nabız (atım/dk): 150"],"dik görünümün balonu");
  await fine(120);  // 30 ölçümlük yol; tarayıcı dokunuştan sonraki ilk birkaç pikseli iletmez
  const each = await drag(await moment(0),await moment(60),60);
  assert.ok(each>=25 && each<=30,"120 noktada titreşim "+each);
  // Eski biçimli günde İstanbul saati gece yarısını aşabilir (yurt dışı); çizgi başa dönmez.
  await close();
  await page.evaluate(()=>{
    state.biometrics[0].raw_payload.telemetry_extra = {intraday_hr:[["22:00",70],["23:58",71],["00:10",72]].map(([time,hr])=>({time,hr}))};
  });
  await show("hr_live");
  await flip("hr_live");
  assert.equal(await heard(),"00:10 72 bpm");
  assert.deepEqual(await page.evaluate(()=>{
    const chart = Chart.getChart("measureChart");
    return [chart.data.datasets[0].data.map(p=>p.x).join(),chart.scales.x.ticks.slice(-2).map(t=>t.label).join(" ")];
  }),["1320,1438,1450","24:00 00:15"]);

  // Tansiyon: eksen tam günlerden oluşur, her tarih bir kez ve ölçüm günleri arasında yazılır.
  const ticks = ()=>page.evaluate(()=>Chart.getChart("labBpChart").scales.x.ticks.map(t=>t.label));
  await show("bp");
  await flip("bp");
  assert.deepEqual(await ticks(),await Promise.all([9,8,7,6,5,4,3,2,1,0].map(async n=>(await day(n)).slice(0,5))));
  await close();
  await page.evaluate(()=>VitalArcCardio.setData(testBp(1),[]));
  await show("bp");
  await flip("bp");
  assert.deepEqual([(await wide()).value,await ticks()],["140/80 mmHg",[(await day(0)).slice(0,5)]],"tek ölçüm");
  await close();
  await page.evaluate(()=>{ VitalArcCardio.setData([],[]); VitalArcCardio.openDetail("bp"); });
  assert.equal(await page.locator("#cardio-detail .va-wide-btn").isVisible(),false,"ölçüm yokken düğme yoktur");

  // Başlık, seçenekler ve grafik her ekranda sığar. Ekran gerçekten yataysa içerik dönmez.
  await page.evaluate(()=>{ state.biometrics = testRows(44); VitalArcCardio.setData(testBp(40),[]); });
  for (const [width,height,touchy] of [[320,568,true],[384,777,true],[412,892,true],[777,384,true],[1280,800,false]]) {
    await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:touchy});
    await page.setViewportSize({width,height});
    for (const theme of ["classic","weather_sunny"]) for (const key of ["sleep","hr_live","hr","bp"]) {
      await page.evaluate(theme=>{ document.documentElement.dataset.theme = theme; },theme);
      await show(key);
      const button = await page.evaluate(sheet=>{ const r = [...document.querySelectorAll(sheet+" .va-wide-btn")].find(b=>b.offsetWidth).getBoundingClientRect(); return [r.width,r.height]; },sheets[key]);
      assert.deepEqual(button,[44,44],key+" düğme dokunma alanı "+width);
      await flip(key);
      assert.deepEqual(await page.evaluate(()=>{
        const turn = document.querySelector(".va-wide > div"), box = e=>({left:e.offsetLeft,right:e.offsetLeft+e.offsetWidth,top:e.offsetTop,bottom:e.offsetTop+e.offsetHeight});
        const [tools,read] = turn.children, a = box(read), b = box(tools), c = box(turn.querySelector(".chart-wrap"));
        const bar = turn.querySelector("#measure-period"), p = bar && box(bar);
        const more = read.lastElementChild, text = more.textContent, range = document.createRange();
        let at = 0;
        return {turned:getComputedStyle(turn).transform!=="none",apart:a.right<=b.left+1,above:Math.max(a.bottom,b.bottom)<=c.top+1,inside:Math.max(b.right,c.right)<=turn.clientWidth && c.bottom<=turn.clientHeight,
          periods:!bar || (p.top>=b.bottom-1 && p.bottom<=c.top+1 && p.left>=a.right-1 && p.right<=turn.clientWidth && [...bar.children].every(e=>e.scrollWidth<=e.clientWidth)),
          text:[...read.children].every(e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+3),row:tools.scrollWidth<=tools.clientWidth+4,  // düğmenin yuvarlağı kenara 4 piksel taşırılır
          whole:text.split(/ · |\n/).every(part=>{  // ayrıntı satırı değerin ortasından bölünmez
            at = text.indexOf(part,at);
            range.setStart(more.firstChild,at);
            range.setEnd(more.firstChild,at += part.length);
            return range.getClientRects().length===1;
          }),
          round:getComputedStyle(tools.querySelector(".va-wide-btn svg")).backgroundColor!==getComputedStyle(turn.parentNode).backgroundColor};
      }),{turned:touchy && height>width,apart:true,above:true,inside:true,periods:true,text:true,row:true,whole:true,round:true},[key,width,theme].join(" "));
      const now = await wide();
      assert.ok(now.fits && now.value,[key,width,theme,"ölçü"].join(" "));
      if (!touchy) {
        const at = await page.evaluate(()=>{ const c = document.querySelector(".va-wide canvas"), r = c.getBoundingClientRect(), a = Chart.getChart(c).chartArea; return {x:r.left+a.left+3,y:r.top+a.top+40}; });
        await page.mouse.move(at.x,at.y);
        await until(()=>true);
        assert.notDeepEqual((await wide()).when,now.when,key+" fareyle gezinme");
      }
    }
  }
  await close();
  await page.evaluate(()=>{
    for (const name of ["testRows","testBp","testBack","testHome"]) delete window[name];
  });
  await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:false});
  await cdp.detach();
  await page.setViewportSize({width:390,height:844});
  console.log("Yatay nabız, uyku ve tansiyon grafikleri geçti.");
};
