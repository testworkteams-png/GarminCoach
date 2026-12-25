(function () {
  "use strict";

  const SUPABASE_URL = "https://htooqswstuuzslvrgxsx.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_5_1RDXV8unnW9ttkHEA_HQ_n8fJrt4I";
  const PARSE_URL = `${SUPABASE_URL}/functions/v1/parse-lab-report`;

  const SYSTEM_GROUPS = [
    { key: "vitamin", title: "Vitamin & Demir", sub: "Enerji, bağışıklık ve depolar" },
    { key: "lipid", title: "Kalp, Kolesterol & Şeker", sub: "Damar ve metabolizma" },
    { key: "organ", title: "Karaciğer, Böbrek & İltihap", sub: "Organ sağlığı" },
    { key: "tiroid", title: "Tiroid & Hormon", sub: "Metabolik denge" },
    { key: "hemogram", title: "Kan Sayımı", sub: "Oksijen ve savunma" },
    { key: "other", title: "Diğer Testler", sub: "Ek laboratuvar ölçümleri" },
  ];

  const BIOMARKER_GUIDE = {
    "Vitamin D (25-OH)": { alias: "Kemik & bağışıklık", desc: "Kemik gücü, bağışıklık yanıtı, kas toparlanması ve uyku kalitesi için temel vitamin." },
    "Vitamin B12": { alias: "Sinir & enerji", desc: "Sinir iletimi, kırmızı kan hücresi üretimi ve zihinsel zindelik için gereklidir." },
    "Folat (B9)": { alias: "Hücre yenilenmesi", desc: "DNA sentezi, kan üretimi ve B12 ile birlikte homosistein dengesi için çalışır." },
    Ferritin: { alias: "Demir deposu", desc: "Vücudun kullanılabilir demir rezervini gösterir; düşüklüğü dayanıklılık ve yorgunluğu doğrudan etkiler." },
    Demir: { alias: "Dolaşımdaki demir", desc: "Oksijen taşınması ve enerji metabolizmasında rol alan anlık serum demir düzeyi." },
    "Demir Bağlama (TDBK)": { alias: "Demir taşıma kapasitesi", desc: "Kandaki proteinlerin demir bağlama kapasitesini ölçer; demir eksikliğinde genellikle yükselir." },
    Magnezyum: { alias: "Kas & sinir dengesi", desc: "Kas gevşemesi, kalp ritmi, enerji üretimi ve derin uyku toparlanmasında görev alır." },
    Kalsiyum: { alias: "Kemik & kas kasılması", desc: "Kemik mineral yoğunluğu, kas kasılması ve sinir iletimi için temel elektrolit." },
    "LDL Kolesterol": { alias: "Kötü kolesterol", desc: "Damar duvarında plak birikimi riskini yansıtan temel kardiyovasküler yük göstergesi." },
    "HDL Kolesterol": { alias: "Koruyucu kolesterol", desc: "Fazla kolesterolü damarlardan karaciğere taşıyan koruyucu lipid fraksiyonu." },
    "Total Kolesterol": { alias: "Toplam kolesterol", desc: "HDL, LDL ve diğer lipid bileşenlerinin toplam dolaşım düzeyi." },
    Trigliserid: { alias: "Kan yağı / enerji", desc: "Öğünler ve karbonhidrat tüketimiyle ilişkili dolaşımdaki yağ; metabolik sağlığı yansıtır." },
    "Glukoz (Açlık)": { alias: "Açlık kan şekeri", desc: "Açlık sonrası bazal kan şekeri; insülin duyarlılığı ve metabolik esneklik göstergesi." },
    HbA1c: { alias: "3 aylık şeker ortalaması", desc: "Son 2–3 aylık ortalama kan şekeri seyrini yansıtan uzun vadeli glisemik gösterge." },
    TSH: { alias: "Tiroid uyarıcı hormon", desc: "Metabolizma hızını, enerji düzeyini ve dinlenik nabzı düzenleyen tiroid kontrol hormonu." },
    "Serbest T4": { alias: "Ana tiroid hormonu", desc: "Tiroid bezinin ürettiği ve dokularda aktif T3'e dönüşen temel metabolik hormon." },
    "Serbest T3": { alias: "Aktif tiroid hormonu", desc: "Hücresel enerji ve ısı üretimini doğrudan yöneten aktif tiroid hormonu." },
    ALT: { alias: "Karaciğer enzimi", desc: "Karaciğer hücre sağlığını ve yüklenmesini gösteren en hassas karaciğer göstergesi." },
    AST: { alias: "Karaciğer & kas enzimi", desc: "Karaciğer yanında ağır antrenman sonrası kas hasarında da yükselebilen enzim." },
    GGT: { alias: "Safra & karaciğer", desc: "Safra yolları ve karaciğer stresine duyarlı enzim göstergesi." },
    ALP: { alias: "Safra & kemik enzimi", desc: "Karaciğer safra akışı ve kemik yapım hızı hakkında bilgi verir." },
    "Bilirubin (Total)": { alias: "Safra pigmenti", desc: "Alyuvar yıkımı ve karaciğerin safra temizleme kapasitesini gösterir." },
    Albümin: { alias: "Temel kan proteini", desc: "Karaciğer protein sentezi, beslenme durumu ve sıvı dengesi göstergesi." },
    Kreatinin: { alias: "Böbrek süzme göstergesi", desc: "Böbreklerin atık temizleme hızını yansıtır; yüksek kas kütlesinde bir miktar yüksek olabilir." },
    eGFR: { alias: "Böbrek süzme hızı", desc: "Böbreklerin dakikada kanı temizleme kapasitesini gösteren tahmini süzme oranı." },
    Üre: { alias: "Protein & sıvı dengesi", desc: "Böbrek fonksiyonu, hidrasyon düzeyi ve protein metabolizması hakkında bilgi verir." },
    "Ürik Asit": { alias: "Pürin metabolizması", desc: "Hücre yenilenmesi ve beslenme kaynaklı pürin yıkım ürünü; eklem ve böbrek sağlığıyla ilişkilidir." },
    CRP: { alias: "İltihap göstergesi", desc: "Vücuttaki enfeksiyon, doku stresi veya sistemik inflamasyonu erken gösteren protein." },
    Sodyum: { alias: "Sıvı & elektrolit", desc: "Vücut sıvı hacmi, tansiyon ve sinir-kas uyarılabilirliğini koruyan ana elektrolit." },
    Potasyum: { alias: "Kalp & kas elektroliti", desc: "Kalp ritmi, kas kasılması ve hücresel sıvı dengesi için kritik mineral." },
    "Hemoglobin (HGB)": { alias: "Oksijen taşıyıcı", desc: "Kırmızı kan hücrelerinde oksijen taşıyan protein; aerobik kapasiteyi doğrudan etkiler." },
    "Hematokrit (HCT)": { alias: "Alyuvar yoğunluğu", desc: "Kan hacminin yüzde kaçının oksijen taşıyan kırmızı kan hücrelerinden oluştuğunu gösterir." },
    "Lökosit (WBC)": { alias: "Beyaz kan hücresi", desc: "Bağışıklık sisteminin enfeksiyonlara ve strese karşı ilk savunma hücreleri." },
    "Eritrosit (RBC)": { alias: "Kırmızı kan hücresi", desc: "Akciğerlerden kaslara ve dokulara oksijen taşıyan hücrelerin sayısı." },
    "Trombosit (PLT)": { alias: "Pıhtılaşma hücresi", desc: "Damar onarımı ve kanın pıhtılaşmasından sorumlu kan pulcukları." },
    MCV: { alias: "Alyuvar boyutu", desc: "Kırmızı kan hücrelerinin ortalama hacmi; B12/folat ve demir dengesi hakkında ipucu verir." },
    RDW: { alias: "Alyuvar boyut dağılımı", desc: "Kırmızı kan hücreleri arasındaki boyut farkını ölçer; erken besin eksikliklerinde yükselir." },
    "Kreatin Kinaz (CK)": { alias: "Kas yükü enzimi", desc: "Yoğun kuvvet veya dayanıklılık antrenmanı sonrası kas lifi onarım yükünü gösterir." },
  };

  const PRIORITY_BONUS = {
    "Vitamin D (25-OH)": 35,
    "Vitamin B12": 32,
    "Folat (B9)": 32,
    Ferritin: 30,
    Demir: 28,
    "LDL Kolesterol": 30,
    "HDL Kolesterol": 28,
    "Total Kolesterol": 26,
    Trigliserid: 26,
    "Glukoz (Açlık)": 28,
    HbA1c: 30,
    TSH: 26,
    "Serbest T4": 24,
    ALT: 22,
    AST: 22,
    CRP: 24,
    Kreatinin: 20,
    eGFR: 20,
    "Hemoglobin (HGB)": 24,
    "Lökosit (WBC)": 20,
    "Trombosit (PLT)": 20,
    Magnezyum: 24,
  };

  const LOW_PRIORITY_HEMO = new Set([
    "Bazofil %", "Bazofil #", "Eozinofil %", "Eozinofil #",
    "Monosit %", "Monosit #", "Lenfosit %", "Lenfosit #",
    "Nötrofil %", "Nötrofil #", "P-LCR", "PCT", "PDW (%)", "PDW (fL)",
  ]);

  const EXACT_CANON = {
    "25-oh vitamin d3": { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" },
    "25-oh vitamin d": { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" },
    "25-oh d3": { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" },
    "vitamin d (25-oh)": { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" },
    "vitamin d3": { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" },
    "vitamin b12": { name: "Vitamin B12", cat: "vitamin", unit: "pg/mL" },
    "b12 vitamini": { name: "Vitamin B12", cat: "vitamin", unit: "pg/mL" },
    folat: { name: "Folat (B9)", cat: "vitamin", unit: "ng/mL" },
    "folat (b9)": { name: "Folat (B9)", cat: "vitamin", unit: "ng/mL" },
    "folik asit (folat)": { name: "Folat (B9)", cat: "vitamin", unit: "ng/mL" },
    "folik asit": { name: "Folat (B9)", cat: "vitamin", unit: "ng/mL" },
    ferritin: { name: "Ferritin", cat: "vitamin", unit: "ng/mL" },
    demir: { name: "Demir", cat: "vitamin", unit: "µg/dL" },
    "demir (serum)": { name: "Demir", cat: "vitamin", unit: "µg/dL" },
    "demir baglama kapasitesi": { name: "Demir Bağlama (TDBK)", cat: "vitamin", unit: "µg/dL" },
    "demir baglama kapasitesi (tdbk)": { name: "Demir Bağlama (TDBK)", cat: "vitamin", unit: "µg/dL" },
    "demir baglama (tdbk)": { name: "Demir Bağlama (TDBK)", cat: "vitamin", unit: "µg/dL" },
    tdbk: { name: "Demir Bağlama (TDBK)", cat: "vitamin", unit: "µg/dL" },
    magnezyum: { name: "Magnezyum", cat: "vitamin", unit: "mg/dL" },
    "magnezyum(mg)": { name: "Magnezyum", cat: "vitamin", unit: "mg/dL" },
    kalsiyum: { name: "Kalsiyum", cat: "vitamin", unit: "mg/dL" },
    "kalsiyum (ca)": { name: "Kalsiyum", cat: "vitamin", unit: "mg/dL" },
    fosfor: { name: "Fosfor", cat: "vitamin", unit: "mg/dL" },
    "fosfor (p)": { name: "Fosfor", cat: "vitamin", unit: "mg/dL" },
    "ldl kolesterol": { name: "LDL Kolesterol", cat: "lipid", unit: "mg/dL" },
    "ldl kolesterol (indirekt, hesaplamali)": { name: "LDL Kolesterol", cat: "lipid", unit: "mg/dL" },
    ldl: { name: "LDL Kolesterol", cat: "lipid", unit: "mg/dL" },
    "hdl kolesterol": { name: "HDL Kolesterol", cat: "lipid", unit: "mg/dL" },
    hdl: { name: "HDL Kolesterol", cat: "lipid", unit: "mg/dL" },
    "kolesterol total": { name: "Total Kolesterol", cat: "lipid", unit: "mg/dL" },
    "total kolesterol": { name: "Total Kolesterol", cat: "lipid", unit: "mg/dL" },
    kolesterol: { name: "Total Kolesterol", cat: "lipid", unit: "mg/dL" },
    trigliserid: { name: "Trigliserid", cat: "lipid", unit: "mg/dL" },
    "glukoz(aclik)": { name: "Glukoz (Açlık)", cat: "lipid", unit: "mg/dL" },
    "glukoz (aclik)": { name: "Glukoz (Açlık)", cat: "lipid", unit: "mg/dL" },
    "glukoz (aclik kan sekeri)": { name: "Glukoz (Açlık)", cat: "lipid", unit: "mg/dL" },
    "aclik kan sekeri": { name: "Glukoz (Açlık)", cat: "lipid", unit: "mg/dL" },
    glukoz: { name: "Glukoz (Açlık)", cat: "lipid", unit: "mg/dL" },
    hba1c: { name: "HbA1c", cat: "lipid", unit: "%" },
    "glike hemoglobin (hb a1c)": { name: "HbA1c", cat: "lipid", unit: "%" },
    alt: { name: "ALT", cat: "organ", unit: "U/L" },
    "alt (sgpt)": { name: "ALT", cat: "organ", unit: "U/L" },
    sgpt: { name: "ALT", cat: "organ", unit: "U/L" },
    "alanin aminotransferaz (alt)": { name: "ALT", cat: "organ", unit: "U/L" },
    ast: { name: "AST", cat: "organ", unit: "U/L" },
    "ast (sgot)": { name: "AST", cat: "organ", unit: "U/L" },
    sgot: { name: "AST", cat: "organ", unit: "U/L" },
    "aspartat transaminaz (ast)": { name: "AST", cat: "organ", unit: "U/L" },
    ggt: { name: "GGT", cat: "organ", unit: "U/L" },
    "gamma glutamil transferaz (ggt)": { name: "GGT", cat: "organ", unit: "U/L" },
    alp: { name: "ALP", cat: "organ", unit: "U/L" },
    "alkalen fosfataz (alp)": { name: "ALP", cat: "organ", unit: "U/L" },
    ldh: { name: "LDH", cat: "organ", unit: "U/L" },
    "laktat dehidrogenaz (ldh)": { name: "LDH", cat: "organ", unit: "U/L" },
    ck: { name: "Kreatin Kinaz (CK)", cat: "organ", unit: "U/L" },
    "kreatin kinaz (ck)": { name: "Kreatin Kinaz (CK)", cat: "organ", unit: "U/L" },
    amilaz: { name: "Amilaz", cat: "organ", unit: "U/L" },
    "bilirubin (total)": { name: "Bilirubin (Total)", cat: "organ", unit: "mg/dL" },
    "total bilirubin": { name: "Bilirubin (Total)", cat: "organ", unit: "mg/dL" },
    "bilirubin (direkt)": { name: "Bilirubin (Direkt)", cat: "organ", unit: "mg/dL" },
    "direkt bilirubin": { name: "Bilirubin (Direkt)", cat: "organ", unit: "mg/dL" },
    albumin: { name: "Albümin", cat: "organ" },
    kreatinin: { name: "Kreatinin", cat: "organ", unit: "mg/dL" },
    egfr: { name: "eGFR", cat: "organ", unit: "mL/dk" },
    "egfr hesaplamasi": { name: "eGFR", cat: "organ", unit: "mL/dk" },
    ure: { name: "Üre", cat: "organ", unit: "mg/dL" },
    "ure (serum/plazma)": { name: "Üre", cat: "organ", unit: "mg/dL" },
    "urik asit": { name: "Ürik Asit", cat: "organ", unit: "mg/dL" },
    crp: { name: "CRP", cat: "organ", unit: "mg/L" },
    "c reaktif protein (crp)": { name: "CRP", cat: "organ", unit: "mg/L" },
    "crp,nefelometrik": { name: "CRP", cat: "organ", unit: "mg/L" },
    "crp, nefelometrik": { name: "CRP", cat: "organ", unit: "mg/L" },
    sodyum: { name: "Sodyum", cat: "organ", unit: "mmol/L" },
    "sodyum (na)": { name: "Sodyum", cat: "organ", unit: "mmol/L" },
    "sodyum (na,serum)": { name: "Sodyum", cat: "organ", unit: "mmol/L" },
    potasyum: { name: "Potasyum", cat: "organ", unit: "mmol/L" },
    "potasyum (k)": { name: "Potasyum", cat: "organ", unit: "mmol/L" },
    "potasyum ( k , serum )": { name: "Potasyum", cat: "organ", unit: "mmol/L" },
    klor: { name: "Klor", cat: "organ", unit: "mmol/L" },
    "klor (cl)": { name: "Klor", cat: "organ", unit: "mmol/L" },
    tsh: { name: "TSH", cat: "tiroid", unit: "mIU/L" },
    "serbest t4": { name: "Serbest T4", cat: "tiroid", unit: "ng/dL" },
    ft4: { name: "Serbest T4", cat: "tiroid", unit: "ng/dL" },
    "serbest t3": { name: "Serbest T3", cat: "tiroid", unit: "pg/mL" },
    ft3: { name: "Serbest T3", cat: "tiroid", unit: "pg/mL" },
    hgb: { name: "Hemoglobin (HGB)", cat: "hemogram", unit: "g/dL" },
    hemoglobin: { name: "Hemoglobin (HGB)", cat: "hemogram", unit: "g/dL" },
    "hemoglobin (hgb)": { name: "Hemoglobin (HGB)", cat: "hemogram", unit: "g/dL" },
    hct: { name: "Hematokrit (HCT)", cat: "hemogram", unit: "%" },
    hematokrit: { name: "Hematokrit (HCT)", cat: "hemogram", unit: "%" },
    "hematokrit (hct)": { name: "Hematokrit (HCT)", cat: "hemogram", unit: "%" },
    wbc: { name: "Lökosit (WBC)", cat: "hemogram", unit: "10^3/µL" },
    "lokosit (wbc)": { name: "Lökosit (WBC)", cat: "hemogram", unit: "10^3/µL" },
    rbc: { name: "Eritrosit (RBC)", cat: "hemogram", unit: "10^6/µL" },
    "eritrosit (rbc)": { name: "Eritrosit (RBC)", cat: "hemogram", unit: "10^6/µL" },
    plt: { name: "Trombosit (PLT)", cat: "hemogram", unit: "10^3/µL" },
    "trombosit (plt)": { name: "Trombosit (PLT)", cat: "hemogram", unit: "10^3/µL" },
    mcv: { name: "MCV", cat: "hemogram", unit: "fL" },
    mch: { name: "MCH", cat: "hemogram", unit: "pg" },
    mchc: { name: "MCHC", cat: "hemogram", unit: "g/dL" },
    rdw: { name: "RDW", cat: "hemogram", unit: "%" },
    "rdw-cv": { name: "RDW", cat: "hemogram", unit: "%" },
    "rdw-sd": { name: "RDW-SD", cat: "hemogram", unit: "fL" },
    mpv: { name: "MPV", cat: "hemogram", unit: "fL" },
    pct: { name: "PCT", cat: "hemogram", unit: "%" },
    "p-lcr": { name: "P-LCR", cat: "hemogram", unit: "%" },
    "% neu": { name: "Nötrofil %", cat: "hemogram", unit: "%" },
    "neu%": { name: "Nötrofil %", cat: "hemogram", unit: "%" },
    "notrofil %": { name: "Nötrofil %", cat: "hemogram", unit: "%" },
    "neu#": { name: "Nötrofil #", cat: "hemogram", unit: "10^3/µL" },
    "notrofil #": { name: "Nötrofil #", cat: "hemogram", unit: "10^3/µL" },
    "% lym": { name: "Lenfosit %", cat: "hemogram", unit: "%" },
    "lym%": { name: "Lenfosit %", cat: "hemogram", unit: "%" },
    "lenfosit %": { name: "Lenfosit %", cat: "hemogram", unit: "%" },
    "lym#": { name: "Lenfosit #", cat: "hemogram", unit: "10^3/µL" },
    "lenfosit #": { name: "Lenfosit #", cat: "hemogram", unit: "10^3/µL" },
    "% mon": { name: "Monosit %", cat: "hemogram", unit: "%" },
    "mono%": { name: "Monosit %", cat: "hemogram", unit: "%" },
    "monosit %": { name: "Monosit %", cat: "hemogram", unit: "%" },
    "mon#": { name: "Monosit #", cat: "hemogram", unit: "10^3/µL" },
    "mono#": { name: "Monosit #", cat: "hemogram", unit: "10^3/µL" },
    "monosit #": { name: "Monosit #", cat: "hemogram", unit: "10^3/µL" },
    "% eo": { name: "Eozinofil %", cat: "hemogram", unit: "%" },
    "eos%": { name: "Eozinofil %", cat: "hemogram", unit: "%" },
    "eozinofil %": { name: "Eozinofil %", cat: "hemogram", unit: "%" },
    "eo#": { name: "Eozinofil #", cat: "hemogram", unit: "10^3/µL" },
    "eos#": { name: "Eozinofil #", cat: "hemogram", unit: "10^3/µL" },
    "eozinofil #": { name: "Eozinofil #", cat: "hemogram", unit: "10^3/µL" },
    "% bas": { name: "Bazofil %", cat: "hemogram", unit: "%" },
    "baso%": { name: "Bazofil %", cat: "hemogram", unit: "%" },
    "bazofil %": { name: "Bazofil %", cat: "hemogram", unit: "%" },
    "bas#": { name: "Bazofil #", cat: "hemogram", unit: "10^3/µL" },
    "baso#": { name: "Bazofil #", cat: "hemogram", unit: "10^3/µL" },
    "bazofil #": { name: "Bazofil #", cat: "hemogram", unit: "10^3/µL" },
  };

  const st = {
    auth: null,
    sb: null,
    reports: [],
    series: [],
    selectedReportId: "all",
    healthSubTab: "overview",
    aiExpanded: false,
    detailTest: null,
    detailChart: null,
    tableQuery: "",
    tableFilter: "all",
    overviewAi: null,
    aiLoading: false,
    aiLoadingTarget: null,
    aiRequestSeq: 0,
    aiError: null,
    aiAttemptedKeys: new Set(),
    selectedTest: null,
    draft: null,
    parsing: false,
    pendingSharedFile: null,
    pendingSharedLabel: null,
    parseAbort: null,
    progTimer: null,
    progVal: 0,
  };

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toast(msg) {
    if (typeof window.showToast === "function") window.showToast(msg);
  }

  function fmtDate(d) {
    if (!d) return "--";
    const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : esc(String(d));
  }

  function fmtShortDate(d) {
    if (!d) return "--";
    const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}.${m[2]}` : esc(String(d));
  }

  function shortLab(name) {
    if (!name) return "";
    return String(name)
      .replace(/İSTANBUL\s+ÜSKÜDAR\s+0*20\s+NOLU\s+AİLE\s+HEKİMLİĞİ\s+BİRİMİ/i, "Üsküdar ASM")
      .replace(/AİLE\s+HEKİMLİĞİ\s+BİRİMİ/i, "ASM")
      .replace(/ÖZEL\s+ERDEM\s+HASTANESİ/i, "Erdem Hst.");
  }

  function normKey(s) {
    return String(s || "")
      .toLocaleLowerCase("tr-TR")
      .replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s")
      .replace(/ı/g, "i").replace(/ö/g, "o").replace(/ç/g, "c")
      .replace(/^tam kan sayimi\s*\(hemogram\)\s*/i, "")
      .replace(/^hemogram\s*[-:]?\s*/i, "")
      .replace(/\s+/g, " ")
      .replace(/[.\s]+$/g, "")
      .trim();
  }

  function canonicalizeLabTest(name, unit, rawName) {
    const cleanInput = String(name || rawName || "").trim();
    const raw = String(rawName || cleanInput).trim();
    const u = unit ? String(unit).trim() : null;
    const k = normKey(cleanInput);
    const rk = normKey(raw);

    if (k === "pdw" || k.startsWith("pdw ") || rk === "pdw") {
      const isPct = (u || "").includes("%") || k.includes("%");
      return { test_name: isPct ? "PDW (%)" : "PDW (fL)", raw_name: raw || cleanInput, category: "hemogram", unit: isPct ? "%" : "fL" };
    }

    let match = EXACT_CANON[k] || EXACT_CANON[rk];
    if (!match) {
      if (/vitamin\s*d|25[-\s]*oh/.test(k)) match = { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" };
      else if (/ldl/.test(k)) match = { name: "LDL Kolesterol", cat: "lipid", unit: "mg/dL" };
      else if (/hdl/.test(k)) match = { name: "HDL Kolesterol", cat: "lipid", unit: "mg/dL" };
      else if (/alanin|\balt\b|\bsgpt\b/.test(k)) match = { name: "ALT", cat: "organ", unit: "U/L" };
      else if (/aspartat|\bast\b|\bsgot\b/.test(k)) match = { name: "AST", cat: "organ", unit: "U/L" };
      else if (/egfr/.test(k)) match = { name: "eGFR", cat: "organ", unit: "mL/dk" };
      else if (/hbsag|anti\s*hb|anti\s*hc|anti\s*hi|vdrl/.test(k)) match = { name: cleanInput, cat: "other" };
    }

    const finalName = match?.name || cleanInput;
    let finalUnit = match?.unit || u;
    if (finalUnit === "ng/L" && finalName === "Vitamin B12") finalUnit = "pg/mL";
    if ((finalUnit === "µg/L" || finalUnit === "ug/L") && finalName === "Folat (B9)") finalUnit = "ng/mL";
    if (finalUnit === "mEq/L" && (finalName === "Sodyum" || finalName === "Potasyum" || finalName === "Klor")) finalUnit = "mmol/L";

    return {
      test_name: finalName,
      raw_name: raw || finalName,
      category: match?.cat || "other",
      unit: finalUnit,
    };
  }

  function flagOf(r) {
    const v = Number(r.value);
    if (r.ref_low !== null && r.ref_low !== undefined && v < Number(r.ref_low)) return "low";
    if (r.ref_high !== null && r.ref_high !== undefined && v > Number(r.ref_high)) return "high";
    if ((r.ref_low === null || r.ref_low === undefined) && (r.ref_high === null || r.ref_high === undefined)) return "none";
    return "ok";
  }

  function refText(r) {
    const lo = r.ref_low, hi = r.ref_high;
    if (lo != null && hi != null) return `${lo} – ${hi}`;
    if (lo != null) return `≥ ${lo}`;
    if (hi != null) return `≤ ${hi}`;
    return "—";
  }

  function fmtDelta(delta, unit) {
    if (delta == null || !Number.isFinite(delta) || Math.abs(delta) < 1e-6) return "";
    const arrow = delta > 0 ? "↑" : "↓";
    const abs = Math.round(Math.abs(delta) * 100) / 100;
    return `${arrow}${abs}${unit ? " " + unit : ""}`;
  }

  function buildBiomarkerSeries() {
    const map = new Map();
    const ascReports = [...st.reports].reverse();
    ascReports.forEach((rp) => {
      rp.results.forEach((r) => {
        const key = r.test_name;
        if (!map.has(key)) {
          map.set(key, { name: key, category: r.category || "other", points: [] });
        }
        map.get(key).points.push({
          report_id: rp.id,
          date: rp.report_date,
          lab_name: rp.lab_name || "",
          value: Number(r.value),
          unit: r.unit || "",
          ref_low: r.ref_low != null ? Number(r.ref_low) : null,
          ref_high: r.ref_high != null ? Number(r.ref_high) : null,
          flag: flagOf(r),
          raw_name: r.raw_name || r.test_name,
        });
      });
    });

    const list = [...map.values()].map((s) => {
      const latest = s.points[s.points.length - 1];
      const prev = s.points.length > 1 ? s.points[s.points.length - 2] : null;
      const delta = prev ? Number(latest.value) - Number(prev.value) : null;
      const isAbnormal = latest.flag === "high" || latest.flag === "low";
      let score = PRIORITY_BONUS[s.name] || 10;
      if (LOW_PRIORITY_HEMO.has(s.name)) score = 1;
      if (isAbnormal) score += 100;
      if (s.points.length >= 2) score += 45;
      if (s.category === "other") score -= 15;
      return { ...s, latest, prev, delta, isAbnormal, score };
    });

    list.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "tr"));
    st.series = list;
  }

  async function getToken() {
    let token = st.auth?.accessToken || null;
    try {
      const { data } = await st.sb.auth.getSession();
      if (data?.session?.access_token) token = data.session.access_token;
    } catch (_) {}
    return token;
  }

  // ---------- Sub-Tab & Modern Biomarker Helpers ----------
  function switchHealthSubTab(tab) {
    const clean = tab === "meds" ? "meds" : tab === "cycle" ? "cycle" : tab === "labs" ? "labs" : "overview";
    st.healthSubTab = clean;
    document.querySelectorAll("#health-sub-nav .health-sub-btn").forEach((btn) => {
      const isAct = btn.getAttribute("data-health-sub") === clean;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-selected", isAct ? "true" : "false");
    });
    document.getElementById("health-panel-overview")?.classList.toggle("hidden", clean !== "overview");
    document.getElementById("health-panel-labs")?.classList.toggle("hidden", clean !== "labs");
    document.getElementById("health-panel-meds")?.classList.toggle("hidden", clean !== "meds");
    document.getElementById("health-panel-cycle")?.classList.toggle("hidden", clean !== "cycle");
    if (clean === "cycle") window.GarminCycle?.renderHealthPanel?.();
    if (clean === "overview") window.VitalArcHealthHub?.render?.();
    if (clean === "labs") ensureAiSummary(false);
  }

  function toggleLabAiExpand() {
    st.aiExpanded = !st.aiExpanded;
    const textEl = document.getElementById("lab-ai-text");
    const btn = document.getElementById("btn-lab-ai-expand");
    if (textEl) textEl.classList.toggle("is-clamped", !st.aiExpanded);
    if (btn) btn.textContent = st.aiExpanded ? "Daralt" : "Devamını gör";
  }

  function getScopedItems() {
    const isAll = st.selectedReportId === "all";
    const rp = isAll ? null : st.reports.find((r) => r.id === st.selectedReportId);
    if (isAll) {
      return st.series.map((s) => ({
        name: s.name,
        category: s.category || "other",
        pt: s.latest,
        prev: s.prev,
        delta: s.delta,
        pointsCount: s.points.length,
        isAbnormal: s.isAbnormal,
        score: s.score,
      }));
    }
    if (!rp) return [];
    return (rp.results || []).map((r) => {
      const sr = st.series.find((x) => x.name === r.test_name);
      const older = (sr?.points || []).filter((p) => p.date < rp.report_date);
      const prev = older.length ? older[older.length - 1] : null;
      const delta = prev ? Number(r.value) - Number(prev.value) : null;
      const fl = flagOf(r);
      const isAbn = fl === "low" || fl === "high";
      let score = PRIORITY_BONUS[r.test_name] || 10;
      if (LOW_PRIORITY_HEMO.has(r.test_name)) score = 1;
      if (isAbn) score += 100;
      return {
        name: r.test_name,
        category: r.category || sr?.category || "other",
        pt: {
          ...r,
          value: Number(r.value),
          ref_low: r.ref_low != null ? Number(r.ref_low) : null,
          ref_high: r.ref_high != null ? Number(r.ref_high) : null,
          flag: fl,
          date: rp.report_date,
          lab_name: rp.lab_name || "",
        },
        prev,
        delta,
        pointsCount: sr ? sr.points.length : 1,
        isAbnormal: isAbn,
        score,
      };
    });
  }

  function buildInlineSpectrumHtml(pt) {
    const lo = pt.ref_low != null ? Number(pt.ref_low) : null;
    const hi = pt.ref_high != null ? Number(pt.ref_high) : null;
    if (lo == null && hi == null) return "";
    const val = Number(pt.value);
    const spanLo = lo != null ? lo : 0;
    const spanHi = hi != null ? hi : Math.max(val * 1.4, spanLo + 10);
    const span = Math.max(spanHi - spanLo, 1e-6);
    const pad = span * 0.28;
    const minPlot = spanLo - pad;
    const maxPlot = spanHi + pad;
    const pct = (v) => Math.min(96, Math.max(4, ((v - minPlot) / (maxPlot - minPlot)) * 100));
    const safeLeft = lo != null ? pct(lo) : 4;
    const safeRight = hi != null ? pct(hi) : 96;
    const dotPct = pct(val);
    const fl = pt.flag || "ok";
    return `<div class="bm-spec-track" aria-hidden="true">
      <span class="bm-spec-safe" style="left:${safeLeft.toFixed(1)}%; width:${Math.max(6, safeRight - safeLeft).toFixed(1)}%;"></span>
      <span class="bm-spec-dot is-${fl}" style="left:${dotPct.toFixed(1)}%;"></span>
    </div>`;
  }

  function renderBiomarkerRowHtml(item) {
    const pt = item.pt;
    const fl = pt.flag || "none";
    const guide = BIOMARKER_GUIDE[item.name];
    const alias = guide?.alias || "";
    const statusLabel = fl === "high" ? "Yüksek" : fl === "low" ? "Düşük" : fl === "ok" ? "Normal" : "Ölçüldü";
    const specHtml = buildInlineSpectrumHtml(pt);
    const deltaStr = pt.unit && pt.unit === item.prev?.unit && item.delta != null && Math.abs(item.delta) > 1e-6 ? fmtDelta(item.delta, "") : "";
    const metaParts = [];
    if (alias) metaParts.push(alias);
    if (item.pointsCount >= 2) metaParts.push(`${item.pointsCount} ölçüm`);
    metaParts.push(fmtShortDate(pt.date));
    const refStr = refText(pt);

    return `<button type="button" class="bm-row is-${fl}" data-lab-action="open-detail" data-lab-test="${esc(item.name)}">
      <div class="bm-row-left">
        <div class="bm-row-title-line">
          <span class="bm-row-name">${esc(item.name)}</span>
        </div>
        <div class="bm-row-meta">${esc(metaParts.join(" · "))}</div>
        ${specHtml ? `<div class="bm-row-spec-wrap">${specHtml}<span class="bm-row-ref mono">Ref ${esc(refStr)}</span></div>` : ""}
      </div>
      <div class="bm-row-right">
        <div class="bm-row-val-line">
          <strong class="bm-row-val mono">${esc(pt.value)}</strong>
          ${pt.unit ? `<span class="bm-row-unit">${esc(pt.unit)}</span>` : ""}
        </div>
        <div class="bm-row-status-line">
          <span class="bm-row-status is-${fl}">${statusLabel}</span>
          ${deltaStr ? `<span class="bm-row-delta mono">${esc(deltaStr)}</span>` : ""}
        </div>
      </div>
    </button>`;
  }

  // ---------- Render: Triage Hero & Report Switcher ----------
  function renderTriageHero() {
    const inRangeEl = document.getElementById("lab-hero-inrange");
    const totalEl = document.getElementById("lab-hero-total");
    const abnEl = document.getElementById("lab-hero-abn");
    const repEl = document.getElementById("lab-hero-reports");
    const barEl = document.getElementById("lab-hero-bar");
    const badge = document.getElementById("lab-badge");
    const segBadge = document.getElementById("health-seg-lab-badge");

    if (!st.auth?.authenticated || !st.reports.length) {
      if (inRangeEl) inRangeEl.textContent = "--";
      if (totalEl) totalEl.textContent = "/ -- normal";
      if (abnEl) abnEl.textContent = "--";
      if (repEl) repEl.textContent = st.auth?.authenticated ? "0" : "--";
      if (barEl) barEl.innerHTML = `<span class="hbar-ok" style="width:0%"></span>`;
      if (badge) {
        badge.className = "health-status-inline";
        badge.textContent = st.auth?.authenticated ? "Rapor bekleniyor" : "--";
      }
      if (segBadge) {
        segBadge.textContent = "--";
        segBadge.className = "health-seg-badge mono";
      }
      return;
    }

    const items = getScopedItems();
    const total = items.length;
    const lowCount = items.filter((i) => i.pt.flag === "low").length;
    const highCount = items.filter((i) => i.pt.flag === "high").length;
    const abnCount = lowCount + highCount;
    const okCount = Math.max(0, total - abnCount);

    if (inRangeEl) inRangeEl.textContent = String(okCount);
    if (totalEl) totalEl.textContent = `/ ${total} normal`;
    if (abnEl) abnEl.textContent = String(abnCount);
    if (repEl) repEl.textContent = String(st.reports.length);

    if (barEl && total > 0) {
      const okPct = (okCount / total) * 100;
      const lowPct = (lowCount / total) * 100;
      const highPct = (highCount / total) * 100;
      barEl.innerHTML = `<span class="hbar-ok" style="width:${okPct.toFixed(1)}%"></span><span class="hbar-low" style="width:${lowPct.toFixed(1)}%"></span><span class="hbar-high" style="width:${highPct.toFixed(1)}%"></span>`;
    }

    if (badge) {
      const dotColor = abnCount ? "#d4943a" : "#5ba87d";
      const txt = abnCount ? `${abnCount} değer dikkat` : "Tümü normal";
      badge.innerHTML = `<span class="readiness-dot" style="background:${dotColor};"></span><span>${txt}</span>`;
    }

    if (segBadge) {
      segBadge.textContent = abnCount ? `${abnCount} dikkat` : `${okCount}/${total}`;
      segBadge.className = `health-seg-badge mono ${abnCount ? "is-warn" : "is-ok"}`;
    }
  }

  function renderReportSwitcher() {
    const sw = document.getElementById("lab-report-switcher");
    const delBtn = document.getElementById("btn-delete-selected-report");

    if (st.selectedReportId !== "all" && !st.reports.some((r) => r.id === st.selectedReportId)) {
      st.selectedReportId = "all";
    }

    const isSingle = st.selectedReportId !== "all" && st.reports.some((r) => r.id === st.selectedReportId);
    if (delBtn) delBtn.classList.toggle("hidden", !isSingle);

    if (!sw) return;
    if (!st.auth?.authenticated) {
      sw.innerHTML = `<div class="auth-hint-box" style="width:100%;">Giriş yaptıktan sonra tahlillerini ekleyebilirsin.</div>`;
      return;
    }
    if (!st.reports.length) {
      sw.innerHTML = `<div class="auth-hint-box" style="width:100%;">Henüz tahlil eklenmedi. E-Nabız veya hastane PDF'i yükleyerek başla.</div>`;
      return;
    }

    const allPill = `<button type="button" class="lab-rep-pill ${st.selectedReportId === "all" ? "active" : ""}" data-lab-action="select-report" data-report-id="all">Tümü · ${st.reports.length}</button>`;
    const repPills = st.reports
      .map((rp) => {
        const abn = rp.results.filter((r) => ["low", "high"].includes(flagOf(r))).length;
        const act = st.selectedReportId === rp.id ? "active" : "";
        const labTxt = shortLab(rp.lab_name);
        const dotHtml = abn ? `<span class="rep-dot is-warn" title="${abn} sınır dışı"></span>` : `<span class="rep-dot is-ok"></span>`;
        return `<button type="button" class="lab-rep-pill ${act}" data-lab-action="select-report" data-report-id="${esc(rp.id)}">${dotHtml}<span>${fmtShortDate(rp.report_date)}${labTxt ? " · " + esc(labTxt) : ""}</span></button>`;
      })
      .join("");
    sw.innerHTML = allPill + repPills;
  }

  // ---------- Render: Editorial AI Summary ----------
  function renderAiBox() {
    const box = document.getElementById("lab-ai-box");
    const scopeEl = document.getElementById("lab-ai-scope");
    const textEl = document.getElementById("lab-ai-text");
    const btnEl = document.getElementById("btn-lab-ai-refresh");
    const expBtn = document.getElementById("btn-lab-ai-expand");
    if (!textEl || !box) return;

    if (!st.auth?.authenticated || !st.reports.length) {
      box.classList.add("hidden");
      return;
    }
    box.classList.remove("hidden");

    const isAll = st.selectedReportId === "all";
    const rp = isAll ? null : st.reports.find((r) => r.id === st.selectedReportId);
    const scopeKey = st.selectedReportId || "all";
    if (scopeEl) scopeEl.textContent = isAll ? "Birleşik" : `${fmtDate(rp?.report_date)}`;
    if (btnEl) btnEl.disabled = st.aiLoading && st.aiLoadingTarget === scopeKey;

    const cachedText = isAll ? st.overviewAi?.summary : rp?.ai_summary;
    let displayStr = "Yorum hazırlanıyor...";
    if (cachedText && !(st.aiLoading && st.aiLoadingTarget === scopeKey)) {
      displayStr = cachedText;
    } else if (st.aiLoading && st.aiLoadingTarget === scopeKey) {
      displayStr = "Tahliller yorumlanıyor (yaklaşık 2–3 sn)...";
    } else if (st.aiError) {
      displayStr = `${st.aiError} (Yenile ikonuyla tekrar deneyebilirsin)`;
    }

    textEl.textContent = displayStr;
    const needsExpand = displayStr.length > 170;
    textEl.classList.toggle("is-clamped", needsExpand && !st.aiExpanded);
    if (expBtn) {
      expBtn.classList.toggle("hidden", !needsExpand);
      expBtn.textContent = st.aiExpanded ? "Daralt" : "Devamını gör";
    }
    window.VitalArcPlan?.applyUiLocks?.();
  }

  // v588 — Sunucu birleşik özeti raporların ve kullanılan ilaçların iziyle saklar (parse-lab-report › fingerprint).
  // Aynı iz burada da kurulur: ilaç listesi ya da raporlar değiştiyse kayıtlı özet eskidir. İlaçlar okunamadıysa boş döner.
  function overviewPrint() {
    if (!window.GarminMeds?.loaded()) return "";
    const ids = st.reports.slice(0, 30).map((r) => r.id).sort().join(",");
    return `${ids}::${window.GarminMeds.activeMeds().map((m) => `${m.name}:${m.dose || ""}`).sort().join(",")}`;
  }

  async function ensureAiSummary(force) {
    if (!st.auth?.authenticated || !st.reports.length) return;
    if (window.VitalArcPlan && !window.VitalArcPlan.can("lab_ocr_ai")) {
      if (force) window.VitalArcPlan.openUpgradeModal("lab_ocr_ai");
      return;
    }
    const scopeKey = st.selectedReportId || "all";
    if (st.aiLoading && st.aiLoadingTarget === scopeKey && !force) return;
    const isAll = scopeKey === "all";
    const rp = isAll ? null : st.reports.find((r) => r.id === scopeKey);
    const print = isAll ? overviewPrint() : "";
    const isCurrent = !print || String(st.overviewAi?.fingerprint).replace(/#\d+/, "") === print;
    const hasCached = isAll ? Boolean(st.overviewAi?.summary) && isCurrent : Boolean(rp?.ai_summary);
    if (!force && (hasCached || st.aiAttemptedKeys.has(scopeKey + print))) return;

    const reqSeq = ++st.aiRequestSeq;
    st.aiAttemptedKeys.add(scopeKey + print);
    st.aiLoading = true;
    st.aiLoadingTarget = scopeKey;
    st.aiError = null;
    renderAiBox();

    try {
      const token = await getToken();
      if (!token) throw new Error("Oturum bulunamadı.");
      const res = await fetch(PARSE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "analyzeSummary", report_id: isAll ? null : scopeKey, force: Boolean(force) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "AI yorumu alınamadı.");
      if (isAll) {
        st.overviewAi = { summary: json.summary, fingerprint: print };
      } else if (rp) {
        rp.ai_summary = json.summary;
      }
      st.aiAttemptedKeys.delete(scopeKey + print); // yalnız yanıt alınamayan içerik yeniden sorulmaz
      if (force) toast("Klinik özet güncellendi.");
    } catch (err) {
      if (st.aiRequestSeq === reqSeq) st.aiError = err?.message || "AI yorumu alınamadı";
    } finally {
      if (st.aiRequestSeq === reqSeq) {
        st.aiLoading = false;
        st.aiLoadingTarget = null;
      }
      renderAiBox();
    }
  }

  // ---------- Render: Section A (Attention) & Section B (Systems) ----------
  function renderAttentionSection() {
    const sec = document.getElementById("lab-attention-section");
    const el = document.getElementById("lab-summary");
    const countEl = document.getElementById("lab-attention-count");
    if (!sec || !el) return;

    if (!st.auth?.authenticated || !st.reports.length) {
      sec.classList.add("hidden");
      el.innerHTML = "";
      return;
    }

    sec.classList.remove("hidden");
    const items = getScopedItems();
    const abnormal = items.filter((i) => i.isAbnormal);
    abnormal.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "tr"));

    if (countEl) countEl.textContent = abnormal.length ? `${abnormal.length} değer` : "Temiz";

    if (!abnormal.length) {
      el.innerHTML = `<div class="health-all-ok-strip">Tüm değerler referans aralığında.</div>`;
      return;
    }

    el.innerHTML = `<div class="bm-list">${abnormal.map(renderBiomarkerRowHtml).join("")}</div>`;
  }

  function renderSystemsSection() {
    const sec = document.getElementById("lab-systems-section");
    const listEl = document.getElementById("lab-systems-list");
    if (!sec || !listEl) return;

    if (!st.auth?.authenticated || !st.reports.length) {
      sec.classList.add("hidden");
      listEl.innerHTML = "";
      return;
    }

    sec.classList.remove("hidden");
    const allItems = getScopedItems();
    const q = st.tableQuery.trim().toLocaleLowerCase("tr-TR");
    const filter = st.tableFilter || "all";

    if (q || filter !== "all") {
      let filtered = allItems;
      if (filter === "abnormal") filtered = filtered.filter((i) => i.isAbnormal);
      else if (filter === "multi") filtered = filtered.filter((i) => i.pointsCount >= 2);
      if (q) {
        filtered = filtered.filter((i) => {
          const alias = BIOMARKER_GUIDE[i.name]?.alias || "";
          return i.name.toLocaleLowerCase("tr-TR").includes(q) || alias.toLocaleLowerCase("tr-TR").includes(q);
        });
      }
      filtered.sort((a, b) => (a.isAbnormal === b.isAbnormal ? b.score - a.score : a.isAbnormal ? -1 : 1) || a.name.localeCompare(b.name, "tr"));
      if (!filtered.length) {
        listEl.innerHTML = `<p class="card-sub" style="padding:12px 0;">Eşleşen test bulunamadı.</p>`;
        return;
      }
      listEl.innerHTML = `<div class="bm-list">${filtered.map(renderBiomarkerRowHtml).join("")}</div>`;
      return;
    }

    const byGroup = new Map();
    SYSTEM_GROUPS.forEach((g) => byGroup.set(g.key, []));
    allItems.forEach((item) => {
      const k = byGroup.has(item.category) ? item.category : "other";
      byGroup.get(k).push(item);
    });

    const sectionsHtml = SYSTEM_GROUPS.map((g) => {
      const items = byGroup.get(g.key) || [];
      if (!items.length) return "";
      items.sort((a, b) => (a.isAbnormal === b.isAbnormal ? b.score - a.score : a.isAbnormal ? -1 : 1) || a.name.localeCompare(b.name, "tr"));
      const abn = items.filter((i) => i.isAbnormal).length;
      const ok = items.length - abn;
      const statusBadge = abn
        ? `<span class="hl-sys-pill is-warn mono">${abn} dikkat</span>`
        : `<span class="hl-sys-pill is-ok mono">${ok}/${items.length}</span>`;
      return `<details class="hl-sys-acc" data-sys="${g.key}">
        <summary class="hl-sys-sum">
          <div class="hl-sys-head-left">
            <span class="hl-sys-title">${esc(g.title)}</span>
            <span class="hl-sys-sub">${esc(g.sub)}</span>
          </div>
          <div class="hl-sys-head-right">
            ${statusBadge}
            <span class="hl-sys-chev" aria-hidden="true"></span>
          </div>
        </summary>
        <div class="hl-sys-body">
          <div class="bm-list">${items.map(renderBiomarkerRowHtml).join("")}</div>
        </div>
      </details>`;
    }).join("");

    listEl.innerHTML = sectionsHtml;
  }

  // ---------- Deep Dive Biomarker Sheet (#lab-detail-sheet) ----------
  function closeLabDetailSheet() {
    document.getElementById("lab-detail-sheet")?.classList.remove("open");
    st.detailTest = null;
    if (st.detailChart) {
      try { st.detailChart.destroy(); } catch (_) {}
      st.detailChart = null;
    }
  }

  function openLabDetailSheet(name) {
    const s = st.series.find((x) => x.name === name);
    const sheet = document.getElementById("lab-detail-sheet");
    if (!s || !sheet) return;

    st.detailTest = name;
    st.selectedTest = name;
    const pt = s.latest;
    const fl = pt.flag || "none";
    const guide = BIOMARKER_GUIDE[name];
    const sysObj = SYSTEM_GROUPS.find((g) => g.key === s.category) || SYSTEM_GROUPS[SYSTEM_GROUPS.length - 1];

    const catEl = document.getElementById("lab-detail-cat");
    const aliasEl = document.getElementById("lab-detail-alias");
    const nameEl = document.getElementById("lab-detail-name");
    const valEl = document.getElementById("lab-detail-val");
    const unitEl = document.getElementById("lab-detail-unit");
    const statusEl = document.getElementById("lab-detail-status");
    const metaEl = document.getElementById("lab-detail-meta");
    const gaugeEl = document.getElementById("lab-detail-gauge");
    const explainEl = document.getElementById("lab-detail-explain-text");
    const chartWrap = document.getElementById("lab-detail-chart-wrap");
    const histEl = document.getElementById("lab-detail-history");

    if (catEl) catEl.textContent = sysObj.title;
    if (aliasEl) {
      aliasEl.textContent = guide?.alias ? `· ${guide.alias}` : "";
    }
    if (nameEl) nameEl.textContent = s.name;
    if (valEl) valEl.textContent = String(pt.value);
    if (unitEl) unitEl.textContent = pt.unit || "";
    if (statusEl) {
      statusEl.className = `lab-detail-status is-${fl}`;
      statusEl.textContent = fl === "high" ? "Üst sınırın üzerinde" : fl === "low" ? "Alt sınırın altında" : fl === "ok" ? "Referans aralığında" : "Ölçüm kaydedildi";
    }
    if (metaEl) {
      const labTxt = shortLab(pt.lab_name);
      metaEl.textContent = `${fmtDate(pt.date)}${labTxt ? " · " + labTxt : ""}`;
    }

    if (gaugeEl) {
      const lo = pt.ref_low;
      const hi = pt.ref_high;
      if (lo == null && hi == null) {
        gaugeEl.innerHTML = `<div class="card-sub">Bu test için sayısal referans aralığı belirtilmemiş.</div>`;
      } else {
        const spanLo = lo != null ? lo : 0;
        const spanHi = hi != null ? hi : Math.max(pt.value * 1.4, spanLo + 10);
        const span = Math.max(spanHi - spanLo, 1e-6);
        const pad = span * 0.25;
        const minPlot = spanLo - pad;
        const maxPlot = spanHi + pad;
        const pctOf = (v) => Math.min(97, Math.max(3, ((v - minPlot) / (maxPlot - minPlot)) * 100));
        const okLeft = lo != null ? pctOf(lo) : 3;
        const okRight = hi != null ? pctOf(hi) : 97;
        const pinPct = pctOf(pt.value);
        gaugeEl.innerHTML = `
          <div class="lab-gauge-track">
            <div class="lab-gauge-safe" style="left:${okLeft.toFixed(1)}%; width:${Math.max(4, okRight - okLeft).toFixed(1)}%;"></div>
            <div class="lab-gauge-pin ${fl}" style="left:${pinPct.toFixed(1)}%;"></div>
          </div>
          <div class="lab-gauge-bounds mono">
            <span>${lo != null ? "Alt: " + lo : ""}</span>
            <span>Ref: ${esc(refText(pt))} ${esc(pt.unit)}</span>
            <span>${hi != null ? "Üst: " + hi : ""}</span>
          </div>`;
      }
    }

    if (explainEl) {
      explainEl.textContent = guide?.desc || "Laboratuvar panelinde takip edilen biyobelirteç. Trend değişimini geçmiş ölçümlerle kıyaslayarak değerlendirebilirsin.";
    }

    if (st.detailChart) {
      try { st.detailChart.destroy(); } catch (_) {}
      st.detailChart = null;
    }

    if (chartWrap) {
      if (s.points.length >= 2 && window.Chart) {
        chartWrap.classList.remove("hidden");
        const canvas = document.getElementById("lab-detail-chart");
        if (canvas) {
          const pts = s.points.filter(x => x.unit && x.unit === pt.unit || x === pt);
          const tickColor = Chart.defaults.color;
          const gridColor = Chart.defaults.borderColor;
          const datasets = [
            {
              label: `${s.name}${pt.unit ? " (" + pt.unit + ")" : ""}`,
              data: pts.map((p) => p.value),
              borderColor: "#5ba87d",
              backgroundColor: "rgba(91, 168, 125, 0.14)",
              pointBackgroundColor: pts.map((p) => (p.flag === "high" ? "#cc584c" : p.flag === "low" ? "#d4943a" : "#5ba87d")),
              tension: 0.25,
              pointRadius: 5,
              fill: true,
            },
          ];
          if (pt.ref_high != null) {
            datasets.push({ label: "Üst sınır", data: pts.map(x => x.ref_high), borderColor: "rgba(204, 88, 76, 0.65)", borderDash: [5, 4], pointRadius: 0, fill: false });
          }
          if (pt.ref_low != null) {
            datasets.push({ label: "Alt sınır", data: pts.map(x => x.ref_low), borderColor: "rgba(212, 148, 58, 0.65)", borderDash: [5, 4], pointRadius: 0, fill: false });
          }
          st.detailChart = new window.Chart(canvas.getContext("2d"), {
            type: "line",
            data: { labels: pts.map((p) => fmtDate(p.date)), datasets },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { labels: { color: tickColor, boxWidth: 10, font: { size: 11 } } } },
              scales: {
                x: { ticks: { color: tickColor, font: { size: 10 } }, grid: { color: gridColor } },
                y: { ticks: { color: tickColor, font: { size: 10 } }, grid: { color: gridColor } },
              },
            },
          });
        }
      } else {
        chartWrap.classList.add("hidden");
      }
    }

    if (histEl) {
      const descPts = [...s.points].reverse();
      histEl.innerHTML = descPts
        .map((p) => {
          const pf = p.flag || "none";
          const stTxt = pf === "high" ? "Yüksek" : pf === "low" ? "Düşük" : pf === "ok" ? "Normal" : "—";
          return `<div class="lab-detail-hist-row">
            <div>
              <strong class="mono">${fmtDate(p.date)}</strong>
              <span>${esc(shortLab(p.lab_name) || "Laboratuvar")}</span>
            </div>
            <div class="lab-detail-hist-right">
              <strong class="mono">${p.value} ${esc(p.unit || "")}</strong>
              <span class="bm-row-status is-${pf}">${stTxt}</span>
            </div>
          </div>`;
        })
        .join("");
    }

    sheet.classList.add("open");
  }

  function renderAll() {
    renderTriageHero();
    renderReportSwitcher();
    renderAiBox();
    renderAttentionSection();
    renderSystemsSection();
  }

  // ---------- Data ----------
  async function refresh() {
    if (!st.sb || !st.auth?.userId) return;
    const uid = st.auth.userId;
    const seq = (st.refreshSeq = (st.refreshSeq || 0) + 1);
    const stale = () => seq !== st.refreshSeq || st.auth?.userId !== uid;
    let reports, results, ov;
    try {
      // Tek istek en çok 1.000 satır döndürür. Trendler tüm raporları kullandığı için arşivi sayfa sayfa oku.
      [reports, results, ov] = await Promise.all([
        readHealthRows("lab_reports", uid),
        readHealthRows("lab_results", uid),
        st.sb.from("lab_ai_overview").select("fingerprint, summary").eq("user_id", uid).maybeSingle(),
      ]);
    } catch (_) {
      if (stale()) return;
      st.loadFailed = true;
      return toast("Tahlil sonuçları alınamadı.");
    }
    if (stale()) return;
    st.loadFailed = false;

    st.overviewAi = ov?.data || null;
    const byReport = {};
    results.forEach((rawRow) => {
      const c = canonicalizeLabTest(rawRow.test_name, rawRow.unit, rawRow.raw_name);
      const r = { ...rawRow, test_name: c.test_name, unit: c.unit, category: rawRow.category || c.category, raw_name: rawRow.raw_name || c.raw_name };
      (byReport[r.report_id] = byReport[r.report_id] || []).push(r);
    });
    st.reports = reports.map((rp) => ({
      ...rp,
      results: (byReport[rp.id] || []).sort((a, b) => a.test_name.localeCompare(b.test_name, "tr")),
    })).sort((a, b) => b.report_date.localeCompare(a.report_date) || b.created_at.localeCompare(a.created_at));
    buildBiomarkerSeries();
    renderAll();
    ensureAiSummary(false);
  }

  async function removeReport(id) {
    if (!st.sb || !st.auth?.userId) return;
    if (!id || !(await VitalArcConfirm({ title: "Tahlil raporu silinsin mi?", body: "Rapor ve tüm değerleri silinir.", action: "Sil", danger: true }))) return;
    const { error } = await st.sb.from("lab_reports").delete().eq("id", id).eq("user_id", st.auth.userId);
    if (error) return toast("Silinemedi: " + error.message);
    st.reports = st.reports.filter((r) => r.id !== id);
    if (st.selectedReportId === id) st.selectedReportId = "all";
    st.overviewAi = null;
    st.aiAttemptedKeys.delete("all");
    buildBiomarkerSeries();
    renderAll();
    if (st.reports.length) ensureAiSummary(true);
  }

  // ---------- Draft modal ----------
  function rowHtml(r, i) {
    const safeNum = (v) => (v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) ? String(Number(v)) : "");
    return `<tr data-i="${i}">
      <td>${r.scanned ? `<small>Belge · ${esc(r.scanned)}</small>` : ""}<input type="text" class="lab-in-name" value="${esc(r.name)}" /><input type="hidden" class="lab-in-raw" value="${esc(r.raw_name || r.name)}" /></td>
      <td><input type="number" step="any" class="lab-in-value" value="${safeNum(r.value)}" /></td>
      <td><input type="text" class="lab-in-unit" value="${esc(r.unit || "")}" /></td>
      <td><input type="number" step="any" class="lab-in-lo" value="${safeNum(r.ref_low)}" /></td>
      <td><input type="number" step="any" class="lab-in-hi" value="${safeNum(r.ref_high)}" /></td>
      <td><button type="button" class="btn btn-sm" data-lab-action="remove-draft-row" data-draft-idx="${i}">✕</button></td>
    </tr>`;
  }

  function collectRows() {
    const rows = [];
    document.querySelectorAll("#lab-draft-body tr").forEach((tr) => {
      const g = (c) => tr.querySelector(c)?.value.trim();
      const n = (c) => {
        const v = g(c);
        if (v === "" || v === undefined) return null;
        const parsed = Number(String(v).replace(",", "."));
        return Number.isFinite(parsed) ? parsed : null;
      };
      const name = g(".lab-in-name");
      const raw = g(".lab-in-raw") || name;
      const c = canonicalizeLabTest(name, g(".lab-in-unit") || null, raw);
      rows.push({
        scanned: st.draft.rows[Number(tr.dataset.i)]?.scanned,
        name: c.test_name,
        raw_name: c.raw_name,
        category: c.category,
        value: n(".lab-in-value"),
        unit: c.unit,
        ref_low: n(".lab-in-lo"),
        ref_high: n(".lab-in-hi"),
      });
    });
    return rows;
  }

  function reviewRows(body, selected) {
    const table = body.closest("table");
    const rows = [...body.rows];
    const count = document.createElement("p");
    count.className = "lab-progress";
    count.setAttribute("role","status");
    table.parentElement.before(count);
    function select(tr) {
      for (const row of rows) row.querySelector(".scan-summary").setAttribute("aria-expanded",String(row === tr));
    }
    function update() {
      let missing = 0;
      for (const tr of rows) {
        const name = tr.querySelector(".lab-in-name").value.trim();
        const value = tr.querySelector(".lab-in-value").value;
        const unit = tr.querySelector(".lab-in-unit").value.trim();
        const incomplete = !name || !value;
        if (incomplete) missing++;
        tr.dataset.missing = String(incomplete);
        const sumBtn = tr.querySelector(".scan-summary");
        const valTxt = value ? `${value}${unit ? ` ${unit}` : ""}` : "Belgeden gir";
        sumBtn.innerHTML = `<span class="ufuk-scan-main"><strong>${esc(name || "Test adı")}</strong><small>${incomplete ? "Eksik alan" : "Okunan değer"}</small></span><span class="ufuk-scan-val">${esc(valTxt)}</span>`;
      }
      const ready = rows.length - missing;
      count.innerHTML = `<span class="ufuk-scan-eyebrow">Tahlil sonuçları</span><strong class="ufuk-scan-total">${rows.length} satır</strong><span class="ufuk-scan-sub">${ready} hazır · ${missing} eksik</span>`;
    }
    for (const tr of rows) {
      [...tr.cells].forEach((cell,i) => {
        const label = ["Test","Sonuç","Birim","Ref. alt","Ref. üst","Kaldır"][i];
        cell.dataset.label = label;
        cell.querySelector("input,button").setAttribute("aria-label",label);
      });
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scan-summary";
      btn.onclick = () => select(tr);
      tr.insertCell(0).append(btn);
    }
    body.oninput = update;
    update();
    select(rows[selected] || rows.find(tr => tr.dataset.missing === "true") || rows[0]);
  }

  function renderDraft(selected) {
    const body = document.getElementById("lab-draft-body");
    if (!body || !st.draft) return;
    document.querySelector("#lab-modal .lab-progress")?.remove();
    body.oninput = null;
    body.innerHTML = st.draft.rows.map(rowHtml).join("");
    reviewRows(body,selected);
    const d = document.getElementById("lab-draft-date");
    const l = document.getElementById("lab-draft-lab");
    document.getElementById("lab-date-photo-hint")?.remove();
    if (d) {
      d.value = st.draft.report_date || (st.draft.source === "ai" ? "" : new Date().toISOString().slice(0, 10));
      if (st.draft.photo_time_note) {
        const hint = document.createElement("small");
        hint.id = "lab-date-photo-hint";
        hint.className = "card-sub";
        hint.style.display = "block";
        hint.style.marginTop = "4px";
        hint.textContent = st.draft.photo_time_note;
        d.after(hint);
        const clearHint = () => { document.getElementById("lab-date-photo-hint")?.remove(); };
        d.addEventListener("input", clearHint, { once: true });
        d.addEventListener("change", clearHint, { once: true });
      }
    }
    if (l) l.value = st.draft.lab_name || "";
    const badge = document.getElementById("lab-modal-source");
    if (badge) {
      badge.textContent = st.draft.source === "ai" ? "Otomatik Okuma" : "Manuel";
      badge.className = `badge ${st.draft.source === "ai" ? "badge-info" : "badge-ok"}`;
    }
  }

  function openModal(draft) {
    if (!st.auth?.authenticated) return toast("Önce giriş yapmalısın.");
    window.closeQuickAddSheet?.();
    const base = draft || { report_date: null, lab_name: "", source: "manual", rows: [{ name: "", raw_name: "", value: null, unit: "", ref_low: null, ref_high: null }] };
    base.rows = (base.rows || []).map((r) => {
      if (!r.name) return r;
      const c = canonicalizeLabTest(r.name, r.unit, r.raw_name);
      return { ...r, name: c.test_name, raw_name: c.raw_name, category: r.category || c.category, unit: c.unit };
    });
    if (base.source === "ai") {
      base.rows.sort((a,b) => Number(!!a.name && a.value != null) - Number(!!b.name && b.value != null));
      for (const r of base.rows) r.scanned = [r.raw_name || r.name, r.value, r.unit].join(" · ");
    }
    st.draft = base;
    renderDraft();
    document.getElementById("lab-modal")?.classList.add("open");
  }

  function closeModal() {
    document.getElementById("lab-modal")?.classList.remove("open");
    st.draft = null;
  }

  function addRow() {
    if (!st.draft) return;
    st.draft.rows = collectRows();
    st.draft.report_date = document.getElementById("lab-draft-date")?.value || null;
    st.draft.lab_name = document.getElementById("lab-draft-lab")?.value || "";
    st.draft.rows.push({ name: "", raw_name: "", value: null, unit: "", ref_low: null, ref_high: null });
    renderDraft(st.draft.rows.length-1);
    document.querySelector("#lab-draft-body .scan-summary[aria-expanded=true]")?.focus();
  }

  function removeRow(i) {
    if (!st.draft) return;
    st.draft.rows = collectRows();
    st.draft.report_date = document.getElementById("lab-draft-date")?.value || null;
    st.draft.lab_name = document.getElementById("lab-draft-lab")?.value || "";
    st.draft.rows.splice(i, 1);
    renderDraft();
  }

  async function saveDraft(ev) {
    ev?.preventDefault();
    if (!st.draft || !st.sb || !st.auth?.userId) return;
    const date = document.getElementById("lab-draft-date")?.value;
    if (!date) return toast("Rapor tarihi zorunlu.");
    const rows = collectRows();
    if (rows.some(r => !r.name || !Number.isFinite(r.value))) return toast("Eksik satırları tamamla veya kaldır.");
    const previous = st.reports.filter(r => r.report_date === date).flatMap(r => r.results);
    const matches = rows.filter((r,i) => previous.some(x => x.test_name === r.name && Number(x.value) === r.value && x.unit === r.unit) ||
      rows.slice(0,i).some(x => x.name === r.name && x.value === r.value && x.unit === r.unit));
    if (matches.length && !(await VitalArcConfirm({ title: "Olası tekrar değerler", body: "Aynı gün ve değerde: " + matches.map(r => r.name).join(", ") + ". Yine de kaydedilsin mi?", action: "Yine de kaydet" }))) return;
    if (!rows.length) return toast("En az bir geçerli değer gerekli.");
    const btn = document.getElementById("lab-save-btn");
    if (btn) btn.disabled = true;
    try {
      const { data: rep, error } = await st.sb
        .from("lab_reports")
        .insert({ user_id: st.auth.userId, report_date: date, lab_name: document.getElementById("lab-draft-lab")?.value.trim() || null, source: st.draft.source })
        .select()
        .single();
      if (error) throw error;
      const { error: e2 } = await st.sb.from("lab_results").insert(
        rows.map((r) => ({
          user_id: st.auth.userId,
          report_id: rep.id,
          test_name: r.name,
          raw_name: r.raw_name || r.name,
          category: r.category || "other",
          value: r.value,
          unit: r.unit,
          ref_low: r.ref_low,
          ref_high: r.ref_high,
        })),
      );
      if (e2) {
        await st.sb.from("lab_reports").delete().eq("id", rep.id);
        throw e2;
      }
      st.selectedReportId = rep.id;
      st.overviewAi = null;
      st.aiAttemptedKeys.delete("all");
      st.aiAttemptedKeys.delete(rep.id);
      closeModal();
      toast(`🩸 ${rows.length} değer kaydedildi`);
      await refresh();
    } catch (err) {
      toast("Kaydedilemedi: " + (err.message || err));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // ---------- Upload + AI ----------
  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Dosya okunamadı."));
      reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "");
      reader.readAsDataURL(file);
    });
  }

  function resizeImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Görsel okunamadı."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Görsel yüklenemedi."));
        img.onload = () => {
          const max = 2000;
          let w = img.width, h = img.height;
          if (w > max || h > max) {
            const r = Math.min(max / w, max / h);
            w = Math.round(w * r);
            h = Math.round(h * r);
          }
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          const out = c.toDataURL("image/jpeg", 0.88).split(",")[1] || "";
          c.width = 0;
          c.height = 0;
          resolve(out);
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  function fmtSize(bytes) {
    const b = Number(bytes || 0);
    if (!b) return "";
    return b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
  }

  function stopProgressTimer() {
    if (st.progTimer) {
      clearInterval(st.progTimer);
      st.progTimer = null;
    }
  }

  function setParseProgress(pct, activeStep) {
    st.progVal = Math.max(0, Math.min(100, Number(pct) || 0));
    const fill = document.getElementById("lab-parse-bar-fill");
    const pctEl = document.getElementById("lab-parse-pct");
    const bar = document.getElementById("lab-parse-progressbar");
    if (fill) fill.style.width = `${st.progVal.toFixed(1)}%`;
    if (pctEl) pctEl.textContent = `${Math.round(st.progVal)}%`;
    if (bar) bar.setAttribute("aria-valuenow", String(Math.round(st.progVal)));

    document.querySelectorAll("#lab-parse-steps .lab-step-item").forEach((el) => {
      const s = Number(el.getAttribute("data-step") || 0);
      el.classList.toggle("done", activeStep > 4 || s < activeStep);
      el.classList.toggle("active", activeStep <= 4 && s === activeStep);
    });
  }

  function openParseOverlay(fileName, fileSize, subNote) {
    stopProgressTimer();
    const overlay = document.getElementById("lab-parse-overlay");
    const icon = document.getElementById("lab-parse-icon");
    const title = document.getElementById("lab-parse-title");
    const meta = document.getElementById("lab-parse-filemeta");
    const fill = document.getElementById("lab-parse-bar-fill");
    const errBox = document.getElementById("lab-parse-error");
    const cancelBtn = document.getElementById("btn-lab-parse-cancel");
    const errBtns = document.getElementById("lab-parse-err-btns");

    const labSteps = [
      "Belge alındı ve hazırlandı",
      "Yapay zeka sonuçları ve referansları tarıyor",
      "Hastane adları standart formata çevriliyor",
      "Kontrol ekranı açılıyor",
    ];
    document.querySelectorAll("#lab-parse-steps .lab-step-item").forEach((el) => {
      const s = Number(el.getAttribute("data-step") || 0);
      const sp = el.querySelector("span:last-child");
      if (sp && labSteps[s - 1]) sp.textContent = labSteps[s - 1];
    });
    if (icon) { icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`; icon.className = "lab-parse-icon"; }
    if (title) title.textContent = "Tahlil Raporu Okunuyor";
    const sizeStr = fmtSize(fileSize);
    if (meta) meta.textContent = subNote || `${fileName || "Belge"}${sizeStr ? " · " + sizeStr : ""}`;
    if (fill) fill.classList.remove("is-error");
    if (errBox) { errBox.textContent = ""; errBox.classList.add("hidden"); }
    if (cancelBtn) cancelBtn.classList.remove("hidden");
    if (errBtns) errBtns.classList.add("hidden");
    setParseProgress(8, 1);
    overlay?.classList.add("open");
  }

  function startSmoothAiProgress() {
    stopProgressTimer();
    st.progTimer = setInterval(() => {
      const remaining = 91 - st.progVal;
      if (remaining <= 0.4) return;
      const next = st.progVal + Math.max(0.4, remaining * 0.075);
      const step = next >= 62 ? 3 : 2;
      setParseProgress(next, step);
    }, 280);
  }

  function showParseOverlayError(msg) {
    stopProgressTimer();
    const icon = document.getElementById("lab-parse-icon");
    const title = document.getElementById("lab-parse-title");
    const fill = document.getElementById("lab-parse-bar-fill");
    const errBox = document.getElementById("lab-parse-error");
    const cancelBtn = document.getElementById("btn-lab-parse-cancel");
    const errBtns = document.getElementById("lab-parse-err-btns");

    if (icon) { icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`; icon.className = "lab-parse-icon is-error"; }
    if (title) title.textContent = "Rapor Okunamadı";
    if (fill) fill.classList.add("is-error");
    if (errBox) { errBox.textContent = msg || "Dosya okunurken hata oluştu."; errBox.classList.remove("hidden"); }
    if (cancelBtn) cancelBtn.classList.add("hidden");
    if (errBtns) errBtns.classList.remove("hidden");
  }

  function closeLabParseOverlay() {
    stopProgressTimer();
    document.getElementById("lab-parse-overlay")?.classList.remove("open");
  }

  function cancelLabParsing() {
    if (st.parseAbort) {
      try { st.parseAbort.abort(); } catch (_) {}
      st.parseAbort = null;
    }
    st.pendingSharedFile = null;
    st.pendingSharedLabel = null;
    st.parsing = false;
    closeLabParseOverlay();
    toast("Tahlil okuma iptal edildi.");
  }

  async function handleFile(file, sourceLabel) {
    if (!file) return;
    const label = sourceLabel || file.name || "Tahlil Belgesi";
    if (!st.auth?.authenticated) {
      st.pendingSharedFile = file;
      st.pendingSharedLabel = label;
      openParseOverlay(label, file.size, `${label} · Oturum doğrulanıyor...`);
      setParseProgress(12, 1);
      return;
    }
    if (st.parsing) return;
    st.parsing = true;
    openParseOverlay(label, file.size);
    setParseProgress(16, 1);

    const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
    st.parseAbort = ac;

    try {
      const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      if (isPdf && file.size > 9 * 1024 * 1024) throw new Error("PDF çok büyük (maks 9 MB).");
      const photoTime = !isPdf ? await window.VitalArcPhotoTime?.extract?.(file).catch(() => null) : null;
      const base64 = isPdf ? await fileToBase64(file) : await resizeImage(file);
      if (ac?.signal?.aborted) return;

      const token = await getToken();
      if (!token) throw new Error("Oturum bulunamadı. Lütfen yeniden giriş yapın.");

      setParseProgress(24, 2);
      startSmoothAiProgress();

      const res = await fetch(PARSE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
        body: JSON.stringify({ file_base64: base64, mime_type: isPdf ? "application/pdf" : "image/jpeg" }),
        signal: ac?.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (ac?.signal?.aborted) return;
      if (json?.code === "UPGRADE_REQUIRED") {
        stopProgressTimer();
        closeLabParseOverlay();
        window.VitalArcPlan?.openUpgradeModal?.("lab_ocr_ai");
        return;
      }
      if (json?.code === "MEDICATION_DOCUMENT" && window.GarminMeds?.scanFile) {
        stopProgressTimer();
        closeLabParseOverlay();
        st.parsing = false;
        document.querySelector('[data-tab="health"]')?.click();
        toast("İlaç raporu algılandı, ilaçlar okunuyor.");
        window.GarminMeds.scanFile(file);
        return;
      }
      if (!res.ok || !json.ok || !json.data) throw new Error(json.error || "Rapor okunamadı.");

      stopProgressTimer();
      setParseProgress(100, 5);
      const icon = document.getElementById("lab-parse-icon");
      const title = document.getElementById("lab-parse-title");
      const count = (json.data.results || []).length;
      if (icon) { icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`; icon.className = "lab-parse-icon is-done"; }
      if (title) title.textContent = `${count} Değer Okundu!`;

      await new Promise((r) => setTimeout(r, 420));
      closeLabParseOverlay();
      const usePhotoDate = !json.data.report_date && Boolean(photoTime?.date);
      openModal({
        report_date: json.data.report_date || (usePhotoDate ? photoTime.date : null),
        photo_time_note: usePhotoDate ? `${window.VitalArcPhotoTime?.label?.(photoTime) || "Fotoğraf zamanından alındı"} · tahlil tarihini kontrol et` : "",
        lab_name: json.data.lab_name || "",
        source: "ai",
        rows: json.data.results,
      });
      toast(`✓ ${count} değer standart formatta okundu — kontrol edip Kaydet'e bas.`);
    } catch (err) {
      if (err?.name === "AbortError" || ac?.signal?.aborted) return;
      showParseOverlayError(err?.message || "Rapor okunamadı.");
    } finally {
      stopProgressTimer();
      if (st.parseAbort === ac) st.parseAbort = null;
      st.parsing = false;
    }
  }

  function bindInput() {
    const input = document.getElementById("lab-file-input");
    if (!input || input.dataset.bound === "1") return;
    input.dataset.bound = "1";
    input.addEventListener("change", (ev) => {
      const f = ev.target?.files?.[0];
      input.value = "";
      if (f) handleFile(f);
    });
  }

  function triggerUpload(mode) {
    window.closeQuickAddSheet?.();
    if (!st.auth?.authenticated) return toast("Önce giriş yapmalısın.");
    if (window.VitalArcPlan && !window.VitalArcPlan.can("lab_ocr_ai")) {
      window.VitalArcPlan.openUpgradeModal("lab_ocr_ai");
      return;
    }
    bindInput();
    const input = document.getElementById("lab-file-input");
    if (!input) return;
    input.accept = mode === "pdf" ? "application/pdf" : mode === "image" ? "image/*" : "application/pdf,image/*";
    input.click();
  }

  // v177 — Paylaşılan PDF EKG de olabilir (Samsung Health Monitor "PDF paylaş"); önce türü sorulur.
  async function routeSharedPdf(file) {
    const cardio = window.VitalArcCardio;
    if (cardio && typeof cardio.chooseSharedPdf === "function") {
      document.querySelector('[data-tab="dashboard"]')?.click();
      cardio.chooseSharedPdf(file, (f) => {
        document.querySelector('[data-tab="health"]')?.click();
        handleFile(f, "Paylaşılan Tahlil PDF");
      });
      return;
    }
    await handleFile(file, "Paylaşılan Tahlil PDF");
  }

  async function checkNativeSharedPdf() {
    try {
      const bridge = window.GarminNativeShare;
      if (!bridge || typeof bridge.consumeSharedPdf !== "function") return false;
      const b64 = bridge.consumeSharedPdf();
      if (!b64 || String(b64).length < 100) return false;
      const bin = atob(String(b64));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const file = new File([bytes], "shared-report.pdf", { type: "application/pdf" });
      await routeSharedPdf(file);
      return true;
    } catch (_) {
      return false;
    }
  }

  async function consumeWebSharedPdfIfAny() {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("shared_lab") !== "1") return false;
      params.delete("shared_lab");
      const cleanUrl = `${window.location.pathname}${params.toString() ? "?" + params.toString() : ""}${window.location.hash || ""}`;
      window.history.replaceState({}, "", cleanUrl);
      if (!("caches" in window)) return false;
      const cache = await caches.open("garmincoach-share-temp-v1");
      const resp = await cache.match("./__shared-lab-pdf");
      if (!resp) return false;
      await cache.delete("./__shared-lab-pdf");
      const blob = await resp.blob();
      if (!blob || blob.size < 100) return false;
      const file = new File([blob], "shared-report.pdf", { type: blob.type || "application/pdf" });
      await routeSharedPdf(file);
      return true;
    } catch (_) {
      return false;
    }
  }

  function bindShareResumeListeners() {
    if (window.__GC_LAB_SHARE_BOUND) return;
    window.__GC_LAB_SHARE_BOUND = true;
    let lastResumeCheckAt = 0;
    const checkWithGuard = () => {
      const now = Date.now();
      if (now - lastResumeCheckAt < 500) return;
      lastResumeCheckAt = now;
      checkNativeSharedPdf();
    };
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") checkWithGuard();
    });
    window.addEventListener("focus", checkWithGuard);
    try {
      window.Capacitor?.Plugins?.App?.addListener?.("appStateChange", (state) => {
        if (state?.isActive) checkWithGuard();
      });
    } catch (_) {}
  }

  function bindDelegatedLabListeners() {
    if (st.delegatedBound) return;
    st.delegatedBound = true;
    ["lab-report-switcher", "lab-summary", "lab-systems-list", "lab-draft-body"].forEach((cid) => {
      const container = document.getElementById(cid);
      if (!container) return;
      container.addEventListener("click", (ev) => {
        const btn = ev.target?.closest?.("[data-lab-action]");
        if (!btn) return;
        const action = btn.getAttribute("data-lab-action");
        if (action === "open-detail") {
          openLabDetailSheet(btn.getAttribute("data-lab-test") || "");
        } else if (action === "select-report") {
          window.selectLabReport(btn.getAttribute("data-report-id") || "all");
        } else if (action === "remove-draft-row") {
          const idx = Number(btn.getAttribute("data-draft-idx"));
          if (Number.isInteger(idx) && idx >= 0) removeRow(idx);
        }
      });
    });
  }

  bindShareResumeListeners();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      checkNativeSharedPdf();
      consumeWebSharedPdfIfAny();
    });
  } else {
    checkNativeSharedPdf();
    consumeWebSharedPdfIfAny();
  }

  async function initForUser(auth, sb) {
    st.auth = auth || null;
    st.sb = sb || null;
    bindInput();
    bindDelegatedLabListeners();
    switchHealthSubTab(st.healthSubTab || "overview");
    if (!window.__GC_LAB_ESC_BOUND) {
      window.__GC_LAB_ESC_BOUND = true;
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && st.detailTest) closeLabDetailSheet();
      });
    }
    buildBiomarkerSeries();
    renderAll();
    if (!auth?.authenticated || !auth?.userId || !sb) return;

    if (st.pendingSharedFile) {
      const f = st.pendingSharedFile;
      const lbl = st.pendingSharedLabel;
      st.pendingSharedFile = null;
      st.pendingSharedLabel = null;
      handleFile(f, lbl);
    } else {
      checkNativeSharedPdf();
      consumeWebSharedPdfIfAny();
    }
    await refresh();
  }

  function reset() {
    st.auth = null;
    st.reports = [];
    st.series = [];
    st.selectedReportId = "all";
    st.selectedTest = null;
    st.aiExpanded = false;
    st.tableQuery = "";
    st.tableFilter = "all";
    st.overviewAi = null;
    st.aiRequestSeq += 1;
    st.aiLoading = false;
    st.aiLoadingTarget = null;
    st.aiError = null;
    st.aiAttemptedKeys.clear();
    st.pendingSharedFile = null;
    st.pendingSharedLabel = null;
    st.parsing = false;
    if (st.parseAbort) {
      try { st.parseAbort.abort(); } catch (_) {}
      st.parseAbort = null;
    }
    if (st.filterTimer) {
      clearTimeout(st.filterTimer);
      st.filterTimer = null;
    }
    stopProgressTimer();
    closeLabParseOverlay();
    closeLabDetailSheet();
    closeModal();
    renderAll();
  }

  window.switchHealthSubTab = switchHealthSubTab;
  window.toggleLabAiExpand = toggleLabAiExpand;
  window.openLabDetailSheet = openLabDetailSheet;
  window.closeLabDetailSheet = closeLabDetailSheet;

  window.selectLabReport = function (id) {
    st.selectedReportId = id || "all";
    st.aiExpanded = false;
    st.aiError = null;
    renderAll();
    ensureAiSummary(false);
  };

  window.refreshLabAiSummary = function (force) {
    const scopeKey = st.selectedReportId || "all";
    st.aiAttemptedKeys.delete(scopeKey);
    st.aiError = null;
    ensureAiSummary(Boolean(force));
  };

  window.filterLabTable = function (q) {
    st.tableQuery = String(q || "");
    const inp = document.getElementById("lab-table-search");
    if (inp && inp.value !== st.tableQuery) inp.value = st.tableQuery;
    document.getElementById("btn-lab-search-clear")?.classList.toggle("hidden", !st.tableQuery.trim());
    if (st.filterTimer) clearTimeout(st.filterTimer);
    st.filterTimer = setTimeout(() => {
      st.filterTimer = null;
      renderSystemsSection();
    }, 150);
  };

  window.setLabTableFilter = function (f) {
    st.tableFilter = f || "all";
    document.querySelectorAll("#lab-table-filters .lab-mini-filter").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-f") === st.tableFilter);
    });
    renderSystemsSection();
  };

  window.deleteSelectedLabReport = function () {
    if (st.selectedReportId && st.selectedReportId !== "all") {
      removeReport(st.selectedReportId);
    }
  };

  window.closeLabParseOverlay = closeLabParseOverlay;
  window.cancelLabParsing = cancelLabParsing;
  window.triggerLabUpload = triggerUpload;
  window.openLabModal = openModal;
  window.closeLabModal = closeModal;
  window.addLabDraftRow = addRow;
  window.removeLabDraftRow = removeRow;
  window.submitLabModal = saveDraft;
  // v220 — Sağlık merkezi (health-hub.js) için özet: rapor sayısı, son tarih, son değeri referans dışı olanlar.
  function getSummary() {
    const reports = Array.isArray(st.reports) ? st.reports : [];
    const latestDate = reports.reduce((m, r) => (r.report_date && (!m || r.report_date > m) ? r.report_date : m), null);
    const abnormal = (st.series || [])
      .filter((s) => s.isAbnormal)
      .map((s) => ({ name: s.name, value: s.latest?.value, unit: s.latest?.unit || "", flag: s.latest?.flag, date: s.latest?.date }));
    return { reportCount: reports.length, latestDate, abnormal };
  }

  window.GarminLabs = {
    getSummary,
    getSeries: () => st.loadFailed ? null : st.series,
    initForUser,
    openModal,
    reset,
    refresh,
    checkNativeSharedPdf,
    onTabShown: () => requestAnimationFrame(() => {
      try { st.detailChart?.resize?.(); } catch (_) {}
    }),
  };
})();
