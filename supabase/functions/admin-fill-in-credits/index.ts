import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_QUANTITY = 50;

type AdjustAction = 'restore_free' | 'grant_credits';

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

function parseQuantity(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isInteger(parsed)) return parsed;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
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

    const callerEmail = user.email?.trim().toLowerCase() ?? '';
    if (!callerEmail || !adminEmails.has(callerEmail)) {
      return jsonResponse({ error: 'Forbidden' }, 403);
    }

    const body = (await req.json().catch(() => null)) as {
      clinicId?: unknown;
      locationId?: unknown;
      action?: unknown;
      quantity?: unknown;
    } | null;

    const clinicId = typeof body?.clinicId === 'string' ? body.clinicId.trim() : '';
    const locationIdRaw =
      typeof body?.locationId === 'string' && body.locationId.trim()
        ? body.locationId.trim()
        : null;
    const action =
      body?.action === 'restore_free' || body?.action === 'grant_credits'
        ? (body.action as AdjustAction)
        : null;
    const quantity = parseQuantity(body?.quantity);

    if (!UUID_PATTERN.test(clinicId)) {
      return jsonResponse({ error: 'Invalid clinic id' }, 400);
    }
    if (locationIdRaw && !UUID_PATTERN.test(locationIdRaw)) {
      return jsonResponse({ error: 'Invalid location id' }, 400);
    }
    if (!action) {
      return jsonResponse({ error: 'action must be restore_free or grant_credits' }, 400);
    }
    if (quantity == null || quantity < 1 || quantity > MAX_QUANTITY) {
      return jsonResponse(
        { error: `quantity must be an integer between 1 and ${MAX_QUANTITY}` },
        400,
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: clinic, error: clinicError } = await adminClient
      .from('clinic_profiles')
      .select('id, clinic_name, account_type')
      .eq('id', clinicId)
      .maybeSingle();

    if (clinicError) {
      return jsonResponse({ error: clinicError.message }, 500);
    }
    if (!clinic) {
      return jsonResponse({ error: 'Clinic not found' }, 404);
    }

    let locationId = locationIdRaw;
    if (locationId) {
      const { data: location, error: locationError } = await adminClient
        .from('clinic_locations')
        .select('id, organization_id')
        .eq('id', locationId)
        .maybeSingle();
      if (locationError) {
        return jsonResponse({ error: locationError.message }, 500);
      }
      if (!location || location.organization_id !== clinicId) {
        return jsonResponse({ error: 'Location not found for this clinic' }, 400);
      }
    }

    if (action === 'grant_credits') {
      if (locationId) {
        return jsonResponse(
          { error: 'Paid credits are clinic-wide. Omit locationId for grant_credits.' },
          400,
        );
      }

      const externalRef = `admin_grant:${user.id}:${clinicId}:${crypto.randomUUID()}`;
      const { error: grantError } = await adminClient.rpc('grant_fill_in_credits', {
        p_clinic_id: clinicId,
        p_quantity: quantity,
        p_external_ref: externalRef,
      });
      if (grantError) {
        return jsonResponse({ error: grantError.message }, 500);
      }

      console.log(
        `[admin-fill-in-credits] ${callerEmail} granted ${quantity} credit(s) to ${clinicId}`,
      );
      return jsonResponse({ success: true, action, quantity, clinicId }, 200);
    }

    // restore_free — capped at free posts currently used in scope
    const { data: usedRaw, error: usedError } = await adminClient.rpc(
      'fill_in_free_posts_used',
      locationId
        ? { p_clinic_id: clinicId, p_location_id: locationId }
        : { p_clinic_id: clinicId },
    );
    if (usedError) {
      return jsonResponse({ error: usedError.message }, 500);
    }

    const used = typeof usedRaw === 'number' ? usedRaw : Number(usedRaw ?? 0);
    if (!Number.isFinite(used) || used < 1) {
      return jsonResponse({ error: 'No free fill-ins to restore for this clinic/site.' }, 400);
    }

    const restoreCount = Math.min(quantity, used);
    const batchId = crypto.randomUUID();
    const rows = Array.from({ length: restoreCount }, (_, index) => ({
      clinic_id: clinicId,
      location_id: locationId,
      shift_post_id: null,
      reason: 'free_refund',
      delta: 0,
      external_ref: `admin_free_refund:${clinicId}:${locationId ?? 'clinic'}:${batchId}:${index}`,
    }));

    const { error: insertError } = await adminClient.from('fill_in_credit_ledger').insert(rows);
    if (insertError) {
      return jsonResponse({ error: insertError.message }, 500);
    }

    console.log(
      `[admin-fill-in-credits] ${callerEmail} restored ${restoreCount} free post(s) for ${clinicId}` +
        (locationId ? ` location=${locationId}` : ''),
    );
    return jsonResponse(
      {
        success: true,
        action,
        quantity: restoreCount,
        requested: quantity,
        clinicId,
        locationId,
        freeUsedBefore: used,
      },
      200,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return jsonResponse({ error: message }, 500);
  }
});
