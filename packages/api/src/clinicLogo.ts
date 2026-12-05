import { getSupabaseClient, getSupabaseConfig } from './client';
import { upsertClinicProfile } from './clinicProfile';

const LOGO_BUCKET = 'clinic-logos';
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_CONTENT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function getClinicLogoStoragePath(clinicId: string, extension = 'jpg'): string {
  return `${clinicId}/logo.${extension}`;
}

export function getClinicLocationLogoStoragePath(
  organizationId: string,
  locationId: string,
  extension = 'jpg',
): string {
  return `${organizationId}/locations/${locationId}/logo.${extension}`;
}

function normalizeStoragePath(storagePath: string) {
  return storagePath.replace(/^\/+/, '');
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function contentTypeToExtension(contentType: string): string {
  switch (contentType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return 'jpg';
  }
}

function getAuthenticatedStorageUrl(storagePath: string) {
  const { url } = getSupabaseConfig();
  const baseUrl = url.replace(/\/$/, '');
  const encodedPath = normalizeStoragePath(storagePath)
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  return `${baseUrl}/storage/v1/object/authenticated/${LOGO_BUCKET}/${encodedPath}`;
}

async function getAuthenticatedStorageHeaders() {
  const { anonKey } = getSupabaseConfig();
  const supabase = getSupabaseClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error('You must be signed in to access this logo');
  }

  return {
    Authorization: `Bearer ${session.access_token}`,
    apikey: anonKey,
  };
}

export async function uploadClinicLogoFromBase64(
  clinicId: string,
  base64: string,
  contentType: string,
  existingStoragePath?: string | null,
): Promise<{ storagePath: string }> {
  const normalizedType = ALLOWED_CONTENT_TYPES.has(contentType) ? contentType : 'image/jpeg';
  const bytes = base64ToBytes(base64);

  if (bytes.byteLength === 0) {
    throw new Error('Selected image is empty. Choose a different image.');
  }
  if (bytes.byteLength > MAX_LOGO_BYTES) {
    throw new Error('Logo must be 2 MB or smaller.');
  }

  const supabase = getSupabaseClient();
  const storagePath = getClinicLogoStoragePath(
    clinicId,
    contentTypeToExtension(normalizedType),
  );

  if (existingStoragePath && existingStoragePath !== storagePath) {
    await supabase.storage.from(LOGO_BUCKET).remove([existingStoragePath]);
  }

  // React Native: send an ArrayBuffer (Blob/FormData uploads stall there).
  const uploadBody = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;

  const { error: uploadError } = await supabase.storage
    .from(LOGO_BUCKET)
    .upload(storagePath, uploadBody, {
      upsert: true,
      contentType: normalizedType,
      cacheControl: '3600',
    });

  if (uploadError) throw uploadError;

  const now = new Date().toISOString();
  // Prefer UPDATE so we only touch logo columns on an existing setup profile.
  // Match by id or organization_id — both are the owner clinic id for orgs.
  const { data: updatedRows, error: updateError } = await supabase
    .from('clinic_profiles')
    .update({
      logo_storage_path: storagePath,
      logo_uploaded_at: now,
      updated_at: now,
    })
    .or(`id.eq.${clinicId},organization_id.eq.${clinicId}`)
    .select('id, logo_storage_path');

  if (updateError) throw updateError;

  const updated = (updatedRows ?? []).find((row) => row.logo_storage_path === storagePath);
  if (!updated) {
    await upsertClinicProfile(clinicId, {
      logo_storage_path: storagePath,
      logo_uploaded_at: now,
    });
  }

  return { storagePath };
}

export async function deleteClinicLogo(
  clinicId: string,
  storagePath?: string | null,
): Promise<void> {
  const supabase = getSupabaseClient();
  const path = storagePath ?? getClinicLogoStoragePath(clinicId);

  if (path) {
    const { error: removeError } = await supabase.storage.from(LOGO_BUCKET).remove([path]);
    if (removeError) throw removeError;
  }

  await upsertClinicProfile(clinicId, {
    logo_storage_path: null,
    logo_uploaded_at: null,
  });
}

export async function uploadClinicLocationLogoFromBase64(
  organizationId: string,
  locationId: string,
  base64: string,
  contentType: string,
  existingStoragePath?: string | null,
): Promise<{ storagePath: string }> {
  const normalizedType = ALLOWED_CONTENT_TYPES.has(contentType) ? contentType : 'image/jpeg';
  const bytes = base64ToBytes(base64);

  if (bytes.byteLength === 0) {
    throw new Error('Selected image is empty. Choose a different image.');
  }
  if (bytes.byteLength > MAX_LOGO_BYTES) {
    throw new Error('Photo must be 2 MB or smaller.');
  }

  const supabase = getSupabaseClient();
  const storagePath = getClinicLocationLogoStoragePath(
    organizationId,
    locationId,
    contentTypeToExtension(normalizedType),
  );

  if (existingStoragePath && existingStoragePath !== storagePath) {
    await supabase.storage.from(LOGO_BUCKET).remove([existingStoragePath]);
  }

  const locationUploadBody = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;

  const { error: uploadError } = await supabase.storage
    .from(LOGO_BUCKET)
    .upload(storagePath, locationUploadBody, {
      upsert: true,
      contentType: normalizedType,
    });

  if (uploadError) throw uploadError;

  const now = new Date().toISOString();
  const { data: location, error: updateError } = await supabase
    .from('clinic_locations')
    .update({
      logo_storage_path: storagePath,
      logo_uploaded_at: now,
      updated_at: now,
    })
    .eq('id', locationId)
    .eq('organization_id', organizationId)
    .select('is_primary, is_active')
    .single();

  if (updateError) throw updateError;

  if (location?.is_primary && location?.is_active) {
    await upsertClinicProfile(organizationId, {
      logo_storage_path: storagePath,
      logo_uploaded_at: now,
    });
  }

  return { storagePath };
}

export async function deleteClinicLocationLogo(
  organizationId: string,
  locationId: string,
  storagePath?: string | null,
): Promise<void> {
  const supabase = getSupabaseClient();
  const path =
    storagePath ?? getClinicLocationLogoStoragePath(organizationId, locationId);

  if (path) {
    const { error: removeError } = await supabase.storage.from(LOGO_BUCKET).remove([path]);
    if (removeError) throw removeError;
  }

  const now = new Date().toISOString();
  const { data: location, error: updateError } = await supabase
    .from('clinic_locations')
    .update({
      logo_storage_path: null,
      logo_uploaded_at: null,
      updated_at: now,
    })
    .eq('id', locationId)
    .eq('organization_id', organizationId)
    .select('is_primary, is_active')
    .single();

  if (updateError) throw updateError;

  if (location?.is_primary && location?.is_active) {
    await upsertClinicProfile(organizationId, {
      logo_storage_path: null,
      logo_uploaded_at: null,
    });
  }
}

export async function getClinicLogoSignedUrl(storagePath: string): Promise<string | null> {
  const normalized = normalizeStoragePath(storagePath);

  // On web, prefer authenticated download → object URL. Signed URLs often
  // appear briefly then fail to render in <img>, which looked like a logo flash.
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const { url, headers } = await getClinicLogoDownloadRequest(normalized);
      const response = await fetch(url, { headers });
      if (response.ok) {
        const blob = await response.blob();
        if (blob.size > 0) {
          return URL.createObjectURL(blob);
        }
      }
    } catch {
      // Fall through to signed URL.
    }
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage
    .from(LOGO_BUCKET)
    .createSignedUrl(normalized, 60 * 60);

  if (error) throw error;
  return data?.signedUrl ?? null;
}

export async function getClinicLogoDownloadRequest(storagePath: string): Promise<{
  url: string;
  headers: Record<string, string>;
}> {
  return {
    url: getAuthenticatedStorageUrl(storagePath),
    headers: await getAuthenticatedStorageHeaders(),
  };
}
