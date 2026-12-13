import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/** Keep in sync with packages/config FILL_IN_PRICE_CAD / FILL_IN_FREE_POSTS_PER_CLINIC. */
const CREDIT_PRICE_CAD = 4.99;
const FREE_ALLOWANCE_FALLBACK = 5;

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function parseAllowlist(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

type WorkerRow = {
  id: string;
  role_type: string | null;
  role_types: string[] | null;
  fill_in_sms_opt_in: boolean | null;
};

type ClinicRow = {
  id: string;
  clinic_name: string | null;
  account_type: string | null;
  created_at: string | null;
};

type LedgerRow = {
  clinic_id: string;
  reason: string;
  delta: number;
};

type ProfileRow = {
  id: string;
  role: string | null;
  display_name: string | null;
  first_name: string | null;
  last_name: string | null;
  created_at: string;
};

type AuthMeta = {
  email: string | null;
  signedUpAt: string | null;
  lastSignInAt: string | null;
};

function resolveWorkerRoles(worker: Pick<WorkerRow, 'role_type' | 'role_types'>): string[] {
  if (Array.isArray(worker.role_types) && worker.role_types.length > 0) {
    return worker.role_types.filter((role): role is string => typeof role === 'string' && role.length > 0);
  }
  if (typeof worker.role_type === 'string' && worker.role_type.length > 0) {
    return [worker.role_type];
  }
  return ['unknown'];
}

function resolveDisplayName(profile: ProfileRow | undefined, email: string | null): string {
  const display = profile?.display_name?.trim();
  if (display) return display;
  const combined = [profile?.first_name, profile?.last_name]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ');
  if (combined) return combined;
  if (email) return email.split('@')[0] || email;
  return 'Unnamed professional';
}

async function fetchAuthMetaByUserIds(
  adminClient: ReturnType<typeof createClient>,
  userIds: string[],
): Promise<Map<string, AuthMeta>> {
  const wanted = new Set(userIds);
  const meta = new Map<string, AuthMeta>();
  if (wanted.size === 0) return meta;

  let page = 1;
  const perPage = 1000;

  while (meta.size < wanted.size) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw error;
    }

    const users = data.users ?? [];
    for (const user of users) {
      if (!wanted.has(user.id)) continue;
      meta.set(user.id, {
        email: user.email?.trim() || null,
        signedUpAt: user.created_at ?? null,
        lastSignInAt: user.last_sign_in_at ?? null,
      });
    }

    if (users.length < perPage) break;
    page += 1;
    if (page > 50) break;
  }

  return meta;
}

async function countPosts(
  adminClient: ReturnType<typeof createClient>,
  table: 'job_posts' | 'shift_posts',
  status: string,
  sourced: boolean,
): Promise<number> {
  const { count, error } = await adminClient
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('status', status)
    .eq('is_sourced', sourced)
    .is('clinic_account_deleted_at', null);
  if (error) throw error;
  return count ?? 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Missing authorization header' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const adminEmails = parseAllowlist(Deno.env.get('ADMIN_EMAILS'));

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'Server configuration error' }, 500);
    }

    if (adminEmails.size === 0) {
      return jsonResponse({ error: 'Admin allowlist is not configured' }, 500);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();

    if (userError || !user) {
      return jsonResponse({ error: 'Invalid or expired session' }, 401);
    }

    const email = user.email?.trim().toLowerCase() ?? '';
    if (!email || !adminEmails.has(email)) {
      return jsonResponse({ error: 'Forbidden' }, 403);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const sevenDaysAgo = daysAgoIso(7);
    const thirtyDaysAgo = daysAgoIso(30);

    const [
      workersResult,
      clinicsResult,
      ledgerResult,
      allowanceResult,
      profilesResult,
      liveClinicFillIns,
      liveSourcedFillIns,
      filledClinicFillIns,
      filledSourcedFillIns,
      openClinicRoles,
      openSourcedRoles,
      filledClinicRoles,
      filledSourcedRoles,
    ] = await Promise.all([
      adminClient
        .from('worker_profiles')
        .select('id, role_type, role_types, fill_in_sms_opt_in')
        .not('setup_completed_at', 'is', null),
      adminClient
        .from('clinic_profiles')
        .select('id, clinic_name, account_type, created_at')
        .not('setup_completed_at', 'is', null),
      adminClient.from('fill_in_credit_ledger').select('clinic_id, reason, delta'),
      adminClient.rpc('fill_in_free_allowance'),
      adminClient
        .from('profiles')
        .select('id, role, display_name, first_name, last_name, created_at'),
      countPosts(adminClient, 'shift_posts', 'live', false),
      countPosts(adminClient, 'shift_posts', 'live', true),
      countPosts(adminClient, 'shift_posts', 'filled', false),
      countPosts(adminClient, 'shift_posts', 'filled', true),
      countPosts(adminClient, 'job_posts', 'live', false),
      countPosts(adminClient, 'job_posts', 'live', true),
      countPosts(adminClient, 'job_posts', 'filled', false),
      countPosts(adminClient, 'job_posts', 'filled', true),
    ]);

    const queryError =
      workersResult.error ?? clinicsResult.error ?? ledgerResult.error ?? profilesResult.error;

    if (queryError) {
      return jsonResponse({ error: queryError.message }, 500);
    }

    const freeAllowance =
      typeof allowanceResult.data === 'number' && Number.isFinite(allowanceResult.data)
        ? allowanceResult.data
        : FREE_ALLOWANCE_FALLBACK;

    const workers = (workersResult.data ?? []) as WorkerRow[];
    const clinics = (clinicsResult.data ?? []) as ClinicRow[];
    const ledger = (ledgerResult.data ?? []) as LedgerRow[];
    const profiles = (profilesResult.data ?? []) as ProfileRow[];
    const profileById = new Map(profiles.map((profile) => [profile.id, profile] as const));

    const authMeta = await fetchAuthMetaByUserIds(adminClient, [
      ...clinics.map((clinic) => clinic.id),
      ...workers.map((worker) => worker.id),
    ]);

    const creditBalanceByClinic = new Map<string, number>();
    const creditsPurchasedByClinic = new Map<string, number>();
    const creditsSpentByClinic = new Map<string, number>();
    const freeUsedByClinic = new Map<string, number>();
    let creditsPurchased = 0;
    let creditsSpent = 0;
    let freeFillInsUsed = 0;

    for (const row of ledger) {
      const delta = Number(row.delta) || 0;
      creditBalanceByClinic.set(
        row.clinic_id,
        (creditBalanceByClinic.get(row.clinic_id) ?? 0) + delta,
      );

      if (row.reason === 'purchase' && delta > 0) {
        creditsPurchased += delta;
        creditsPurchasedByClinic.set(
          row.clinic_id,
          (creditsPurchasedByClinic.get(row.clinic_id) ?? 0) + delta,
        );
      } else if (row.reason === 'spend') {
        creditsSpent += 1;
        creditsSpentByClinic.set(
          row.clinic_id,
          (creditsSpentByClinic.get(row.clinic_id) ?? 0) + 1,
        );
      } else if (row.reason === 'refund') {
        creditsSpent = Math.max(0, creditsSpent - 1);
        creditsSpentByClinic.set(
          row.clinic_id,
          Math.max(0, (creditsSpentByClinic.get(row.clinic_id) ?? 0) - 1),
        );
      } else if (row.reason === 'free_post') {
        freeFillInsUsed += 1;
        freeUsedByClinic.set(
          row.clinic_id,
          (freeUsedByClinic.get(row.clinic_id) ?? 0) + 1,
        );
      } else if (row.reason === 'free_refund') {
        freeFillInsUsed = Math.max(0, freeFillInsUsed - 1);
        freeUsedByClinic.set(
          row.clinic_id,
          Math.max(0, (freeUsedByClinic.get(row.clinic_id) ?? 0) - 1),
        );
      }
    }

    let creditsOutstanding = 0;
    for (const balance of creditBalanceByClinic.values()) {
      if (balance > 0) creditsOutstanding += balance;
    }

    const roleCounts = new Map<string, number>();
    let smsOptedInProfessionals = 0;
    for (const worker of workers) {
      if (worker.fill_in_sms_opt_in) smsOptedInProfessionals += 1;
      for (const role of resolveWorkerRoles(worker)) {
        roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
      }
    }

    const professionalsByRole = [...roleCounts.entries()]
      .map(([role, count]) => ({ role, count }))
      .sort((a, b) => b.count - a.count || a.role.localeCompare(b.role));

    const accountTypeCounts = new Map<string, number>();
    const clinicRows = clinics
      .map((clinic) => {
        const accountType = clinic.account_type === 'group' ? 'group' : 'individual';
        accountTypeCounts.set(accountType, (accountTypeCounts.get(accountType) ?? 0) + 1);
        const auth = authMeta.get(clinic.id);
        return {
          id: clinic.id,
          clinicName: clinic.clinic_name?.trim() || 'Unnamed clinic',
          email: auth?.email ?? null,
          accountType,
          creditBalance: creditBalanceByClinic.get(clinic.id) ?? 0,
          creditsPurchased: creditsPurchasedByClinic.get(clinic.id) ?? 0,
          creditsSpent: creditsSpentByClinic.get(clinic.id) ?? 0,
          freeFillInsUsed: freeUsedByClinic.get(clinic.id) ?? 0,
          freeAllowance,
          signedUpAt: auth?.signedUpAt ?? clinic.created_at,
          lastSignInAt: auth?.lastSignInAt ?? null,
        };
      })
      .sort((a, b) => a.clinicName.localeCompare(b.clinicName));

    const accountTypeMix = [...accountTypeCounts.entries()]
      .map(([accountType, count]) => ({ accountType, count }))
      .sort((a, b) => b.count - a.count || a.accountType.localeCompare(b.accountType));

    const professionalRows = workers
      .map((worker) => {
        const profile = profileById.get(worker.id);
        const auth = authMeta.get(worker.id);
        const roles = resolveWorkerRoles(worker);
        return {
          id: worker.id,
          name: resolveDisplayName(profile, auth?.email ?? null),
          email: auth?.email ?? null,
          roles,
          smsOptIn: Boolean(worker.fill_in_sms_opt_in),
          signedUpAt: auth?.signedUpAt ?? profile?.created_at ?? null,
          lastSignInAt: auth?.lastSignInAt ?? null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const signups7d = profiles.filter((p) => p.created_at >= sevenDaysAgo).length;
    const signups30d = profiles.filter((p) => p.created_at >= thirtyDaysAgo).length;

    return jsonResponse(
      {
        generatedAt: new Date().toISOString(),
        product: {
          model: 'fill_in_credits',
          creditPriceCad: CREDIT_PRICE_CAD,
          freeAllowance,
        },
        kpis: {
          professionals: workers.length,
          clinics: clinics.length,
          signups7d,
          signups30d,
          liveClinicFillIns,
          liveSourcedFillIns,
          filledClinicFillIns,
          filledSourcedFillIns,
          openClinicRoles,
          openSourcedRoles,
          filledClinicRoles,
          filledSourcedRoles,
          creditsPurchased,
          creditsOutstanding,
          creditsSpent,
          freeFillInsUsed,
          smsOptedInProfessionals,
        },
        professionalsByRole,
        accountTypeMix,
        clinics: clinicRows,
        professionals: professionalRows,
      },
      200,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return jsonResponse({ error: message }, 500);
  }
});
