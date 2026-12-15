// Chrome içinde benzetilmiş Android köprüsü ve yapay kayıtlar. Gerçek istek yapılmaz.
module.exports = async (page,owner) => {
  await page.reload();
  await page.evaluate(async()=>{
    const q = s=>document.querySelector(s);
    const check = (ok,msg)=>{if (!ok || VitalArcFresh.active()) throw Error(msg);};
    const actions = [];
    window.fetch = async (_,options)=>{
      const {action,code} = JSON.parse(options.body);
      actions.push(action);
      return {ok:true,json:async()=>({ok:true,valid:code==="TEST",error:"Test yanıtı"})};
    };
    q("#auth-tab-register").click();
    q("#reg-invite-code").value="no";
    check(!(await validateInviteCodeInput()),"Geçersiz davet");
    q("#reg-invite-code").value="test";
    check(await validateInviteCodeInput(),"Davet");
    q("#auth-tab-login").click();
    q("#login-username").value="test@example.invalid";
    await submitAppLogin({preventDefault(){}});
    check(q("#auth-error-msg").textContent.includes("Test yanıtı"),"Hatalı giriş");
    q("[data-pwreset=open]").click();
    q("[data-pwreset=request]").click();
    await new Promise(r=>setTimeout(r,0));
    check(!q("#pw-reset-step-2").classList.contains("hidden"),"Sıfırlama");
    q("#pw-reset-code").value="123456";
    q("#pw-reset-new").value=q("#pw-reset-new-2").value="test-only";
    q("[data-pwreset=redeem]").click();
    await new Promise(r=>setTimeout(r,0));
    check(actions.includes("redeemPasswordReset") && !q("#auth-login-form").classList.contains("hidden"),"Girişe dön");
  });
  await page.reload();
  if (!(await owner())) throw Error("Test oturumu");
  await page.evaluate(async()=>{
    const q = s=>document.querySelector(s);
    const check = (ok,msg)=>{if (!ok) throw Error(msg);};
    const events = {};
    window.Capacitor={Plugins:{App:{addListener:(k,f)=>events[k]=f}}};
    initCapacitorBackButton();
    window.VitalArcApp={getAppInfoJson:()=>JSON.stringify({versionCode:10,versionName:"test",supportsSelfUpdate:true})};
    let latest=10;
    window.fetch=async()=>({ok:true,json:async()=>({ok:true,latest_version_code:latest})});
    const updater=VitalArcUpdater;
    updater.init({engineUrl:"https://local.test/check"});
    await updater.checkNow();
    const summary=()=>q(".fa-update strong").textContent;
    check(summary()==="Uygulama güncel",summary());
    latest++;
    await updater.checkNow();
    check(summary()==="Güncelleme var",summary());
    for(const [state,label] of [["installing","Kurulum bekleniyor"],["install_incomplete","Kurulum tamamlanmadı"],["error","İndirme başarısız"]]) {
      updater.onNativeUpdateState({state});
      check(summary()===label,summary());
    }
    const canvas=document.createElement("canvas");
    const ctx=canvas.getContext("2d");
    ctx.beginPath();
    for(let i=0;i<300;i++) ctx.lineTo(i,75+30*Math.sin(i/8));
    ctx.stroke();
    const data=await new Promise(resolve=>canvas.toBlob(resolve));
    const rows=[1,2].map(id=>({id,recorded_at:new Date(Date.now()-id*86400000).toISOString(),source_path:"sample.png",avg_hr:60+id,ai_comment:"Test"}));
    const cardio=VitalArcCardio;
    cardio.init({getAuth:()=>state.auth,sb:{storage:{from:()=>({download:async()=>({data})})}}});
    VitalArcHC.isHealthConnectUser=()=>true;
    let granted=false;
    window.VitalArcHealthConnect={getStatusJson:()=>"{}",diagnoseAsync:id=>VitalArcHcDiag.onNativeDiagResult(id,{
      at:Date.now(),types:{steps:{granted,count:granted?1:0}}
    })};
    await VitalArcHcDiag.open();
    check(q("[data-hc-priority] [data-hcd-act=perm]"),"İzin reddi");
    granted=true;
    await VitalArcHcDiag.open();
    check(!q("[data-hc-priority]") && q("#ecg-sheet .hcd-sum.is-ok"),"İzin dönüşü");
    cardio.closeSheet();
    cardio.setData([],rows);
    cardio.openEcgResult(rows[0]);
    await new Promise(r=>setTimeout(r,0));
    check(q(".ecg-cmp-item") && q(".ecg-trace-img"),"İz ve önceki kayıt");
    q("[data-ecg-trace]").click();
    await new Promise(r=>setTimeout(r,0));
    check(q("#ecg-trace-viewer.open img"),"Tam ekran");
    events.backButton();
    check(!q("#ecg-trace-viewer.open") && q("#ecg-sheet.open"),"Sonuca dön");
    events.backButton();
    check(!q("#ecg-sheet.open"),"Sonucu kapat");
    cardio.clearSession();
    check(!q("#ecg-trace-viewer") && !cardio.getEcgHistory().length,"Oturumu temizle");
  });
  console.log("Örnek giriş, davet, şifre, Android güncelleme, EKG ve geri tuşu geçti.");
};
