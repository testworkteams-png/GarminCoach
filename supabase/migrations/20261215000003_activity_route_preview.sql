-- GPS'li aktiviteler için hafif mini rota önizlemesi (en fazla 28 [lat, lon] noktası, 4 ondalık).
-- Ağır time_series çekmeden liste sorgularında hızlı SVG rota çizimi sağlar.

alter table public.activities
  add column if not exists route_preview jsonb;

update public.activities a
set route_preview = sub.preview
from (
  select
    act.user_id,
    act.activity_id,
    (
      select jsonb_agg(
        jsonb_build_array(
          round((p.elem->>0)::numeric, 4),
          round((p.elem->>1)::numeric, 4)
        )
        order by p.ord
      )
      from (
        select
          elem,
          ord,
          count(*) over () as total,
          greatest(1, ceil((count(*) over () - 1)::numeric / 26))::int as stride
        from jsonb_array_elements(
          case when jsonb_typeof(act.time_series->'route') = 'array' then act.time_series->'route' else '[]'::jsonb end
        ) with ordinality as r(elem, ord)
        where (case when jsonb_typeof(elem) = 'array' then jsonb_array_length(elem) else 0 end) >= 2
          and (elem->>0) ~ '^-?\d+(\.\d+)?$'
          and (elem->>1) ~ '^-?\d+(\.\d+)?$'
      ) p
      where p.total >= 2
        and (
          p.total <= 28
          or p.ord = 1
          or p.ord = p.total
          or mod((p.ord - 1)::int, p.stride) = 0
        )
    ) as preview
  from public.activities act
  where act.route_preview is null
    and (case when jsonb_typeof(act.time_series->'route') = 'array' then jsonb_array_length(act.time_series->'route') else 0 end) >= 2
) sub
where a.user_id = sub.user_id
  and a.activity_id = sub.activity_id
  and (case when jsonb_typeof(sub.preview) = 'array' then jsonb_array_length(sub.preview) else 0 end) >= 2;
