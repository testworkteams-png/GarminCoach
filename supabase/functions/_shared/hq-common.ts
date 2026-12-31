// hq-summary ve hq-admin işlevlerinin ortak parçaları: yanıt, anahtar denetimi ve sayfalı okuma.
const PAGE = 1000;

export function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function sameKey(a: string, b: string): Promise<boolean> {
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((diff, v, i) => diff | (v ^ y[i]), 0) === 0;
}

// PostgREST bir istekte en çok 1000 satır verir.
export async function all(page: (from: number, to: number) => any): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

export async function listAccounts(db: any): Promise<{ id: string; created_at: string; email: string | null }[]> {
  const list: any[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) throw error;
    list.push(...data.users.map((u: any) => ({ id: u.id, created_at: u.created_at, email: u.email || null })));
    if (data.users.length < PAGE) return list;
  }
}
