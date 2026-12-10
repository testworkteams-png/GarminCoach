-- web v244 / engine v105 — Kişisel kuvvet planı veriye taşındı.
-- Daha önce yönetici hesabının kendi 3'lü kuvvet rotasyonu (hareket adları, 10 kg, 4x15) koda sabit yazılıydı ve
-- tüm kullanıcılara (Kas & Plan, Özet, sabah raporu YZ bağlamı, YZ koç) gösteriliyordu.
-- Artık plan kullanıcıya özel: athlete_settings.strength_plan (null → genel kas grubu blokları, hareket/kilo yok).
-- Biçim: [{ "id", "title", "muscles": ["Göğüs"|"Ön Kol"|"Omuz"|"Sırt"|"Core"|"Bacak"], "note", "weight", "sets", "reps" }]

alter table public.athlete_settings add column if not exists strength_plan jsonb;

update public.athlete_settings
set strength_plan = '[
  {"id":"chest_arms","title":"Kochler - Göğüs & Ön Kol","muscles":["Göğüs","Ön Kol"],"note":"Dumbbell Flye 4x15 + Hammer Curl 4x15 (10 kg)","weight":10,"sets":4,"reps":15},
  {"id":"shoulders_back","title":"Kochler - Omuz & Sırt","muscles":["Omuz","Sırt"],"note":"Lat Pulldown 4x15 + Overhead Press 4x15 (10 kg)","weight":10,"sets":4,"reps":15},
  {"id":"core_legs","title":"Ab Roller & Squat","muscles":["Core","Bacak"],"note":"Kneeling Ab Wheel 4x15 + Squat 4x20","weight":10,"sets":4,"reps":15}
]'::jsonb
where user_id = 'c4953941-0b4f-42b1-b18c-a3c8693aa32f' and strength_plan is null;
