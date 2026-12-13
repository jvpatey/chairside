import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/** Keep in sync with packages/config FILL_IN_PRICE_CAD / FILL_IN_FREE_POSTS_PER_CLINIC. */
const CREDIT_PRICE_CAD = 4.99;
const FREE_ALLOWANCE_FALLBACK = 5;
/**
 * Internal test clinic logins omitted from admin KPIs, credit aggregates, filled lists,
 * and signup counts. They still appear in the Clinics directory so credits can be tested.
 */
const EXCLUDED_STAT_EMAILS = new Set([
  'jeffreyvpatey@outlook.com',
  'sahand.seifi@gmail.com',
]);
/** Clinic name `test` is omitted from KPIs and the directory entirely. */
const EXCLUDED_STAT_CLINIC_NAMES = new Set(['test']);

function isExcludedClinicName(name: string | null | undefined): boolean {
  return EXCLUDED_STAT_CLINIC_NAMES.has(name?.trim().toLowerCase() ?? '');
}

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

type LocationRow = {
  id: string;
  organization_id: string;
  name: string | null;
  city: string | null;
  province: string | null;
  is_active: boolean | null;
  is_primary: boolean | null;
};

type FilledShiftRow = {
  id: string;
  clinic_id: string | null;
  location_id: string | null;
  role_type: string | null;
  shift_date: string | null;
  is_sourced: boolean | null;
  display_clinic_name: string | null;
  updated_at: string;
};

type FilledJobRow = {
  id: string;
  clinic_id: string | null;
  location_id: string | null;
  title: string | null;
  role_type: string | null;
  is_sourced: boolean | null;
  display_clinic_name: string | null;
  updated_at: string;
};

type LedgerRow = {
  clinic_id: string;
  location_id: string | null;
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
  excludeClinicIds: string[] = [],
): Promise<number> {
  let query = adminClient
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('status', status)
    .eq('is_sourced', sourced)
    .is('clinic_account_deleted_at', null);
  if (excludeClinicIds.length === 1) {
    query = query.or(`clinic_id.is.null,clinic_id.neq.${excludeClinicIds[0]}`);
  } else if (excludeClinicIds.length > 1) {
    query = query.or(`clinic_id.is.null,clinic_id.not.in.(${excludeClinicIds.join(',')})`);
  }
  const { count, error } = await query;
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
      locationsResult,
      ledgerResult,
      allowanceResult,
      profilesResult,
      filledShiftsResult,
      filledJobsResult,
    ] = await Promise.all([
      adminClient
        .from('worker_profiles')
        .select('id, role_type, role_types, fill_in_sms_opt_in')
        .not('setup_completed_at', 'is', null),
      adminClient
        .from('clinic_profiles')
        .select('id, clinic_name, account_type, created_at')
        .not('setup_completed_at', 'is', null),
      adminClient
        .from('clinic_locations')
        .select('id, organization_id, name, city, province, is_active, is_primary'),
      adminClient.from('fill_in_credit_ledger').select('clinic_id, location_id, reason, delta'),
      adminClient.rpc('fill_in_free_allowance'),
      adminClient
        .from('profiles')
        .select('id, role, display_name, first_name, last_name, created_at'),
      adminClient
        .from('shift_posts')
        .select(
          'id, clinic_id, location_id, role_type, shift_date, is_sourced, display_clinic_name, updated_at',
        )
        .eq('status', 'filled')
        .is('clinic_account_deleted_at', null),
      adminClient
        .from('job_posts')
        .select(
          'id, clinic_id, location_id, title, role_type, is_sourced, display_clinic_name, updated_at',
        )
        .eq('status', 'filled')
        .is('clinic_account_deleted_at', null),
    ]);

    const queryError =
      workersResult.error ??
      clinicsResult.error ??
      locationsResult.error ??
      ledgerResult.error ??
      profilesResult.error ??
      filledShiftsResult.error ??
      filledJobsResult.error;

    if (queryError) {
      return jsonResponse({ error: queryError.message }, 500);
    }

    const freeAllowance =
      typeof allowanceResult.data === 'number' && Number.isFinite(allowanceResult.data)
        ? allowanceResult.data
        : FREE_ALLOWANCE_FALLBACK;

    const workers = (workersResult.data ?? []) as WorkerRow[];
    const clinics = (clinicsResult.data ?? []) as ClinicRow[];
    const locationRows = (locationsResult.data ?? []) as LocationRow[];
    const locationsByOrg = new Map<
      string,
      Array<{
        id: string;
        name: string;
        city: string | null;
        province: string | null;
        isActive: boolean;
        isPrimary: boolean;
      }>
    >();
    for (const location of locationRows) {
      const orgId = location.organization_id;
      if (!orgId) continue;
      const list = locationsByOrg.get(orgId) ?? [];
      list.push({
        id: location.id,
        name: location.name?.trim() || 'Unnamed clinic',
        city: location.city?.trim() || null,
        province: location.province?.trim() || null,
        isActive: location.is_active !== false,
        isPrimary: location.is_primary === true,
      });
      locationsByOrg.set(orgId, list);
    }
    for (const list of locationsByOrg.values()) {
      list.sort(
        (a, b) =>
          Number(b.isPrimary) - Number(a.isPrimary) ||
          Number(b.isActive) - Number(a.isActive) ||
          a.name.localeCompare(b.name),
      );
    }
    const ledger = (ledgerResult.data ?? []) as LedgerRow[];
    const profiles = (profilesResult.data ?? []) as ProfileRow[];
    const profileById = new Map(profiles.map((profile) => [profile.id, profile] as const));

    const authMeta = await fetchAuthMetaByUserIds(adminClient, [
      ...clinics.map((clinic) => clinic.id),
      ...workers.map((worker) => worker.id),
    ]);

    const excludedClinicIds = new Set(
      clinics
        .filter((clinic) => {
          const clinicEmail = authMeta.get(clinic.id)?.email?.trim().toLowerCase() ?? '';
          return (
            EXCLUDED_STAT_EMAILS.has(clinicEmail) || isExcludedClinicName(clinic.clinic_name)
          );
        })
        .map((clinic) => clinic.id),
    );
    const statsClinics = clinics.filter((clinic) => !excludedClinicIds.has(clinic.id));
    const excludedClinicIdList = [...excludedClinicIds];

    const [
      liveClinicFillIns,
      liveSourcedFillIns,
      filledClinicFillIns,
      filledSourcedFillIns,
      openClinicRoles,
      openSourcedRoles,
      filledClinicRoles,
      filledSourcedRoles,
    ] = await Promise.all([
      countPosts(adminClient, 'shift_posts', 'live', false, excludedClinicIdList),
      countPosts(adminClient, 'shift_posts', 'live', true, excludedClinicIdList),
      countPosts(adminClient, 'shift_posts', 'filled', false, excludedClinicIdList),
      countPosts(adminClient, 'shift_posts', 'filled', true, excludedClinicIdList),
      countPosts(adminClient, 'job_posts', 'live', false, excludedClinicIdList),
      countPosts(adminClient, 'job_posts', 'live', true, excludedClinicIdList),
      countPosts(adminClient, 'job_posts', 'filled', false, excludedClinicIdList),
      countPosts(adminClient, 'job_posts', 'filled', true, excludedClinicIdList),
    ]);

    const creditBalanceByClinic = new Map<string, number>();
    const creditsPurchasedByClinic = new Map<string, number>();
    const creditsSpentByClinic = new Map<string, number>();
    const freeUsedByClinic = new Map<string, number>();
    const creditsSpentByLocation = new Map<string, number>();
    const freeUsedByLocation = new Map<string, number>();

    const bump = (map: Map<string, number>, key: string, amount: number) => {
      map.set(key, Math.max(0, (map.get(key) ?? 0) + amount));
    };
    let creditsPurchased = 0;
    let creditsSpent = 0;
    let freeFillInsUsed = 0;

    for (const row of ledger) {
      const excludedFromKpis = excludedClinicIds.has(row.clinic_id);
      const delta = Number(row.delta) || 0;
      // Per-clinic maps include test emails so the directory can show real balances.
      creditBalanceByClinic.set(
        row.clinic_id,
        (creditBalanceByClinic.get(row.clinic_id) ?? 0) + delta,
      );

      if (row.reason === 'purchase' && delta > 0) {
        if (!excludedFromKpis) creditsPurchased += delta;
        creditsPurchasedByClinic.set(
          row.clinic_id,
          (creditsPurchasedByClinic.get(row.clinic_id) ?? 0) + delta,
        );
      } else if (row.reason === 'spend') {
        if (!excludedFromKpis) creditsSpent += 1;
        bump(creditsSpentByClinic, row.clinic_id, 1);
        if (row.location_id) bump(creditsSpentByLocation, row.location_id, 1);
      } else if (row.reason === 'refund') {
        if (!excludedFromKpis) creditsSpent = Math.max(0, creditsSpent - 1);
        bump(creditsSpentByClinic, row.clinic_id, -1);
        if (row.location_id) bump(creditsSpentByLocation, row.location_id, -1);
      } else if (row.reason === 'free_post') {
        if (!excludedFromKpis) freeFillInsUsed += 1;
        bump(freeUsedByClinic, row.clinic_id, 1);
        if (row.location_id) bump(freeUsedByLocation, row.location_id, 1);
      } else if (row.reason === 'free_refund') {
        if (!excludedFromKpis) freeFillInsUsed = Math.max(0, freeFillInsUsed - 1);
        bump(freeUsedByClinic, row.clinic_id, -1);
        if (row.location_id) bump(freeUsedByLocation, row.location_id, -1);
      }
    }

    let creditsOutstanding = 0;
    for (const clinic of statsClinics) {
      const balance = creditBalanceByClinic.get(clinic.id) ?? 0;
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
    for (const clinic of statsClinics) {
      const accountType = clinic.account_type === 'group' ? 'group' : 'individual';
      accountTypeCounts.set(accountType, (accountTypeCounts.get(accountType) ?? 0) + 1);
    }

    // Directory includes email-excluded test clinics; name `test` stays hidden.
    const directoryClinics = clinics.filter(
      (clinic) => !isExcludedClinicName(clinic.clinic_name),
    );
    const clinicRows = directoryClinics
      .map((clinic) => {
        const accountType = clinic.account_type === 'group' ? 'group' : 'individual';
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
          locations:
            accountType === 'group'
              ? (locationsByOrg.get(clinic.id) ?? []).map((location) => ({
                  ...location,
                  creditsSpent: creditsSpentByLocation.get(location.id) ?? 0,
                  freeFillInsUsed: freeUsedByLocation.get(location.id) ?? 0,
                  freeAllowance,
                }))
              : [],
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

    const signups7d = profiles.filter(
      (p) => p.created_at >= sevenDaysAgo && !excludedClinicIds.has(p.id),
    ).length;
    const signups30d = profiles.filter(
      (p) => p.created_at >= thirtyDaysAgo && !excludedClinicIds.has(p.id),
    ).length;

    const clinicNameById = new Map(
      statsClinics.map((clinic) => [clinic.id, clinic.clinic_name?.trim() || 'Unnamed clinic'] as const),
    );
    const locationNameById = new Map(
      locationRows.map((location) => [location.id, location.name?.trim() || 'Unnamed clinic'] as const),
    );

    const filledShifts = ((filledShiftsResult.data ?? []) as FilledShiftRow[]).filter(
      (row) => !row.clinic_id || !excludedClinicIds.has(row.clinic_id),
    );
    const filledJobs = ((filledJobsResult.data ?? []) as FilledJobRow[]).filter(
      (row) => !row.clinic_id || !excludedClinicIds.has(row.clinic_id),
    );

    const filledPlacements = [
      ...filledShifts.map((row) => ({
        id: row.id,
        kind: 'fill_in' as const,
        clinicId: row.clinic_id,
        locationId: row.location_id,
        clinicName: row.is_sourced
          ? row.display_clinic_name?.trim() || 'Sourced listing'
          : (row.clinic_id ? clinicNameById.get(row.clinic_id) : null) || 'Unknown clinic',
        locationName: row.location_id ? locationNameById.get(row.location_id) ?? null : null,
        title: row.role_type?.trim() || 'Fill-in',
        shiftDate: row.shift_date,
        filledAt: row.updated_at,
        isSourced: row.is_sourced === true,
      })),
      ...filledJobs.map((row) => ({
        id: row.id,
        kind: 'role' as const,
        clinicId: row.clinic_id,
        locationId: row.location_id,
        clinicName: row.is_sourced
          ? row.display_clinic_name?.trim() || 'Sourced listing'
          : (row.clinic_id ? clinicNameById.get(row.clinic_id) : null) || 'Unknown clinic',
        locationName: row.location_id ? locationNameById.get(row.location_id) ?? null : null,
        title: row.title?.trim() || row.role_type?.trim() || 'Role',
        shiftDate: null,
        filledAt: row.updated_at,
        isSourced: row.is_sourced === true,
      })),
    ]
      .filter(
        (item) =>
          !isExcludedClinicName(item.clinicName) && !isExcludedClinicName(item.locationName),
      )
      .sort((a, b) => {
        const left = a.filledAt ? new Date(a.filledAt).getTime() : 0;
        const right = b.filledAt ? new Date(b.filledAt).getTime() : 0;
        return right - left;
      });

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
          clinics: statsClinics.length,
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
        filledPlacements,
      },
      200,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return jsonResponse({ error: message }, 500);
  }
});
