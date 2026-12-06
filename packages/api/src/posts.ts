import type { ClinicPlan, RoleType } from '@chairside/config';
import {
  isDecidedApplicationStatus,
  isWorkerJobApplicationPipelineActive,
} from '@chairside/config';
import { isMatchableSoftware } from '@chairside/core';
import { isClinicApplicationHighlighted } from './applicationNotificationPredicates';
import { getClinicPlanMap } from './billing';
import { getSupabaseClient } from './client';
import { throwWithMessage } from './errors';
import {
  getJobPostScreeningQuestions,
  replaceJobPostScreeningQuestions,
  type ScreeningQuestion,
  type ScreeningQuestionInput,
} from './screening';
import type { ClinicAccountType } from './types';

export type { RoleType } from '@chairside/config';
export type JobPostStatus = 'live' | 'paused' | 'filled' | 'closed';
export type ShiftPostStatus = 'draft' | 'live' | 'filled' | 'closed';
/** @deprecated Use JobPostStatus or ShiftPostStatus */
export type PostStatus = ShiftPostStatus;
export type EmploymentType = 'permanent' | 'part-time' | 'temp' | 'fill-in';
export type ShiftUrgency = 'normal' | 'urgent' | 'same_day';

export type SourcedListingFields = {
  is_sourced?: boolean;
  display_clinic_name?: string | null;
  display_city?: string | null;
  display_province?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  external_url?: string | null;
  admin_notes?: string | null;
};

export type JobPost = {
  id: string;
  clinic_id: string | null;
  organization_id?: string | null;
  location_id?: string | null;
  posted_by_membership_id?: string | null;
  posted_by_display_name?: string | null;
  posted_by_title?: string | null;
  role_type: RoleType;
  employment_type: EmploymentType;
  title: string;
  wage_range: string | null;
  schedule: string | null;
  description: string | null;
  required_qualifications: string[];
  preferred_qualifications: string[];
  specialty: string;
  software_used: string[];
  start_date: string | null;
  benefits: string | null;
  offerings: string[];
  screening_enabled: boolean;
  status: JobPostStatus;
  created_at: string;
  updated_at: string;
} & SourcedListingFields;

export type JobPostWithScreening = JobPost & {
  screening_questions: ScreeningQuestion[];
};

export type ShiftPost = {
  id: string;
  clinic_id: string | null;
  organization_id?: string | null;
  location_id?: string | null;
  posted_by_membership_id?: string | null;
  posted_by_display_name?: string | null;
  posted_by_title?: string | null;
  role_type: RoleType;
  /** Null only for sourced fill-ins that omit schedule details. */
  shift_date: string | null;
  start_time: string | null;
  end_time: string | null;
  /** Clinic fill-in where hours are to be discussed (times are null). */
  hours_tbd?: boolean | null;
  compensation: string | null;
  urgency: ShiftUrgency;
  description: string | null;
  status: ShiftPostStatus;
  created_at: string;
  updated_at: string;
} & SourcedListingFields;

export function isSourcedListing(
  post: Pick<SourcedListingFields, 'is_sourced'> | null | undefined,
): boolean {
  return post?.is_sourced === true;
}

export type ClinicDashboardCounts = {
  openRoles: number;
  fillInsPosted: number;
  /** Active role applications (excludes hidden and fill-in cover requests). */
  totalApplications: number;
  /** Unviewed role applications (status applied). */
  newApplications: number;
  /** Live roles created in the last 7 days. */
  openRolesWeekDelta: number;
  /** Live fill-ins created in the last 7 days. */
  fillInsWeekDelta: number;
  /** Role applications created in the last 7 days. */
  applicationsWeekDelta: number;
};

export type CreateJobPostInput = {
  role_type: RoleType;
  employment_type: EmploymentType;
  title: string;
  wage_range?: string;
  schedule?: string;
  description?: string;
  specialty?: string;
  software_used?: string[];
  start_date?: string;
  benefits?: string;
  offerings?: string[];
  screening_enabled?: boolean;
  screeningQuestions?: ScreeningQuestionInput[];
  status?: JobPostStatus;
  location_id?: string | null;
  organization_id?: string | null;
  posted_by_membership_id?: string | null;
  posted_by_display_name?: string | null;
  posted_by_title?: string | null;
};

export type CreateShiftPostInput = {
  role_type: RoleType;
  shift_date: string;
  /** Required unless hours_tbd is true. */
  start_time?: string | null;
  end_time?: string | null;
  /** Hours to be discussed: times must be omitted. */
  hours_tbd?: boolean;
  compensation?: string;
  urgency?: ShiftUrgency;
  description?: string;
  status?: ShiftPostStatus;
  location_id?: string | null;
  organization_id?: string | null;
  posted_by_membership_id?: string | null;
  posted_by_display_name?: string | null;
  posted_by_title?: string | null;
};

export type UpdateJobPostInput = Partial<CreateJobPostInput>;

export type UpdateShiftPostInput = Partial<CreateShiftPostInput>;

/** Shared viewing filter for group clinics (`'all'` / omitted = no filter). */
export type ClinicLocationScopeOptions = {
  locationIds?: string[] | 'all';
};

export function isEmptyLocationScope(
  locationIds?: string[] | 'all',
): boolean {
  return Array.isArray(locationIds) && locationIds.length === 0;
}

export function isActiveLocationScope(
  locationIds?: string[] | 'all',
): locationIds is string[] {
  return Array.isArray(locationIds);
}

export async function listJobPosts(
  clinicId: string,
  options?: ClinicLocationScopeOptions,
): Promise<JobPost[]> {
  const supabase = getSupabaseClient();
  if (isEmptyLocationScope(options?.locationIds)) return [];

  let query = supabase
    .from('job_posts')
    .select('*')
    .or(`clinic_id.eq.${clinicId},organization_id.eq.${clinicId}`)
    .order('created_at', { ascending: false });

  if (isActiveLocationScope(options?.locationIds)) {
    query = query.in('location_id', options.locationIds);
  }

  const { data, error } = await query;

  if (error) throw error;
  return (data ?? []) as JobPost[];
}

export async function listShiftPosts(
  clinicId: string,
  options?: ClinicLocationScopeOptions,
): Promise<ShiftPost[]> {
  const supabase = getSupabaseClient();
  if (isEmptyLocationScope(options?.locationIds)) return [];

  let query = supabase
    .from('shift_posts')
    .select('*')
    .or(`clinic_id.eq.${clinicId},organization_id.eq.${clinicId}`)
    .order('created_at', { ascending: false });

  if (isActiveLocationScope(options?.locationIds)) {
    query = query.in('location_id', options.locationIds);
  }

  const { data, error } = await query;

  if (error) throw error;
  return (data ?? []) as ShiftPost[];
}

export async function getJobPost(clinicId: string, jobId: string): Promise<JobPost | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('job_posts')
    .select('*')
    .eq('id', jobId)
    .eq('clinic_id', clinicId)
    .maybeSingle();

  if (error) throw error;
  return data as JobPost | null;
}

export async function getJobPostWithScreening(
  clinicId: string,
  jobId: string,
): Promise<JobPostWithScreening | null> {
  const job = await getJobPost(clinicId, jobId);
  if (!job) return null;

  let screeningQuestions: ScreeningQuestion[] = [];
  if (job.screening_enabled) {
    const supabase = getSupabaseClient();
    const { data: clinic, error: clinicError } = await supabase
      .from('clinic_profiles')
      .select('province')
      .eq('id', clinicId)
      .maybeSingle();

    if (clinicError) throw clinicError;
    screeningQuestions = await getJobPostScreeningQuestions(jobId, {
      province: clinic?.province ?? null,
    });
  }

  return { ...job, screening_questions: screeningQuestions };
}

export async function updateJobPost(
  clinicId: string,
  jobId: string,
  input: UpdateJobPostInput,
): Promise<JobPost> {
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();

  const patch: Record<string, unknown> = { updated_at: now };

  if (input.role_type !== undefined) patch.role_type = input.role_type;
  if (input.employment_type !== undefined) patch.employment_type = input.employment_type;
  if (input.title !== undefined) patch.title = input.title;
  if (input.wage_range !== undefined) patch.wage_range = input.wage_range || null;
  if (input.schedule !== undefined) patch.schedule = input.schedule || null;
  if (input.description !== undefined) patch.description = input.description || null;
  if (input.specialty !== undefined) patch.specialty = input.specialty;
  if (input.software_used !== undefined) patch.software_used = input.software_used;
  if (input.start_date !== undefined) patch.start_date = input.start_date || null;
  if (input.benefits !== undefined) patch.benefits = input.benefits || null;
  if (input.offerings !== undefined) patch.offerings = input.offerings;
  if (input.screening_enabled !== undefined) patch.screening_enabled = input.screening_enabled;
  if (input.status !== undefined) patch.status = input.status;
  if (input.location_id !== undefined) patch.location_id = input.location_id;

  const { data, error } = await supabase
    .from('job_posts')
    .update(patch)
    .eq('id', jobId)
    .eq('clinic_id', clinicId)
    .select('*')
    .single();

  if (error) throwWithMessage(error, 'Could not save role.');

  if (input.screeningQuestions !== undefined || input.screening_enabled !== undefined) {
    const enabled = input.screening_enabled ?? (data as JobPost).screening_enabled;
    await replaceJobPostScreeningQuestions(
      clinicId,
      jobId,
      enabled,
      input.screeningQuestions ?? [],
    );
  }

  return data as JobPost;
}

export async function updateJobPostStatus(
  clinicId: string,
  jobId: string,
  status: JobPostStatus,
): Promise<JobPost> {
  return updateJobPost(clinicId, jobId, { status });
}

export async function deleteJobPost(clinicId: string, jobId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('job_posts')
    .delete()
    .eq('id', jobId)
    .eq('clinic_id', clinicId);

  if (error) throw error;
}

export async function getJobPostApplicationCount(clinicId: string, jobId: string): Promise<number> {
  const supabase = getSupabaseClient();

  const { data: job, error: jobError } = await supabase
    .from('job_posts')
    .select('id')
    .eq('id', jobId)
    .eq('clinic_id', clinicId)
    .maybeSingle();

  if (jobError) throw jobError;
  if (!job) return 0;

  const { count, error } = await supabase
    .from('applications')
    .select('id', { count: 'exact', head: true })
    .eq('job_post_id', jobId);

  if (error) throw error;
  return count ?? 0;
}

export async function createJobPost(clinicId: string, input: CreateJobPostInput): Promise<JobPost> {
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();

  let specialty = input.specialty;
  let softwareUsed = input.software_used;

  if (specialty === undefined || softwareUsed === undefined) {
    const { data: clinicProfile, error: profileError } = await supabase
      .from('clinic_profiles')
      .select('specialty, software_used')
      .eq('id', clinicId)
      .maybeSingle();

    if (profileError) throwWithMessage(profileError, 'Could not load clinic profile.');

    if (specialty === undefined) {
      specialty = clinicProfile?.specialty ?? 'general';
    }
    if (softwareUsed === undefined) {
      softwareUsed = (clinicProfile?.software_used ?? []).filter(isMatchableSoftware);
    }
  }

  const { data, error } = await supabase
    .from('job_posts')
    .insert({
      clinic_id: clinicId,
      organization_id: input.organization_id ?? clinicId,
      location_id: input.location_id ?? null,
      posted_by_membership_id: input.posted_by_membership_id ?? null,
      posted_by_display_name: input.posted_by_display_name ?? null,
      posted_by_title: input.posted_by_title ?? null,
      role_type: input.role_type,
      employment_type: input.employment_type,
      title: input.title,
      wage_range: input.wage_range ?? null,
      schedule: input.schedule ?? null,
      description: input.description ?? null,
      specialty,
      software_used: softwareUsed,
      start_date: input.start_date ?? null,
      benefits: input.benefits ?? null,
      offerings: input.offerings ?? [],
      screening_enabled: input.screening_enabled ?? false,
      status: input.status ?? 'live',
      updated_at: now,
    })
    .select('*')
    .single();

  if (error) throwWithMessage(error, 'Could not publish role.');

  const job = data as JobPost;
  if (input.screening_enabled && input.screeningQuestions?.length) {
    await replaceJobPostScreeningQuestions(clinicId, job.id, true, input.screeningQuestions);
  }

  return job;
}

export async function createShiftPost(
  clinicId: string,
  input: CreateShiftPostInput,
): Promise<ShiftPost> {
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from('shift_posts')
    .insert({
      clinic_id: clinicId,
      organization_id: input.organization_id ?? clinicId,
      location_id: input.location_id ?? null,
      posted_by_membership_id: input.posted_by_membership_id ?? null,
      posted_by_display_name: input.posted_by_display_name ?? null,
      posted_by_title: input.posted_by_title ?? null,
      role_type: input.role_type,
      shift_date: input.shift_date,
      hours_tbd: input.hours_tbd === true,
      start_time: input.hours_tbd ? null : (input.start_time ?? null),
      end_time: input.hours_tbd ? null : (input.end_time ?? null),
      compensation: input.compensation ?? null,
      urgency: input.urgency ?? 'normal',
      description: input.description ?? null,
      status: input.status ?? 'live',
      updated_at: now,
    })
    .select('*')
    .single();

  if (error) throwWithMessage(error, 'Could not publish fill-in.');
  return data as ShiftPost;
}

export async function getShiftPost(clinicId: string, shiftId: string): Promise<ShiftPost | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('shift_posts')
    .select('*')
    .eq('id', shiftId)
    .or(`clinic_id.eq.${clinicId},organization_id.eq.${clinicId}`)
    .maybeSingle();

  if (error) throw error;
  return data as ShiftPost | null;
}

export async function updateShiftPost(
  clinicId: string,
  shiftId: string,
  input: UpdateShiftPostInput,
): Promise<ShiftPost> {
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();

  const patch: Record<string, unknown> = { updated_at: now };

  if (input.role_type !== undefined) patch.role_type = input.role_type;
  if (input.shift_date !== undefined) patch.shift_date = input.shift_date;
  if (input.hours_tbd !== undefined) patch.hours_tbd = input.hours_tbd === true;
  if (input.hours_tbd === true) {
    patch.start_time = null;
    patch.end_time = null;
  } else {
    if (input.start_time !== undefined) patch.start_time = input.start_time;
    if (input.end_time !== undefined) patch.end_time = input.end_time;
  }
  if (input.compensation !== undefined) patch.compensation = input.compensation || null;
  if (input.urgency !== undefined) patch.urgency = input.urgency;
  if (input.description !== undefined) patch.description = input.description || null;
  if (input.status !== undefined) patch.status = input.status;
  if (input.location_id !== undefined) patch.location_id = input.location_id;

  const { data, error } = await supabase
    .from('shift_posts')
    .update(patch)
    .eq('id', shiftId)
    .or(`clinic_id.eq.${clinicId},organization_id.eq.${clinicId}`)
    .select('*')
    .single();

  if (error) throw error;
  return data as ShiftPost;
}

export async function updateShiftPostStatus(
  clinicId: string,
  shiftId: string,
  status: ShiftPostStatus,
): Promise<ShiftPost> {
  return updateShiftPost(clinicId, shiftId, { status });
}

export type CloseShiftPostResult = {
  shift: ShiftPost;
  /** True when a live fill-in was closed within the grace window and its credit returned. */
  refunded: boolean;
};

/**
 * Close a fill-in. Uses the close_shift_post RPC (migration 144), which returns the charge
 * when the fill-in was closed within 15 minutes of going live.
 */
export async function closeShiftPost(
  clinicId: string,
  shiftId: string,
): Promise<CloseShiftPostResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('close_shift_post', {
    p_shift_post_id: shiftId,
  });

  if (error) throw error;
  const refunded = Boolean((data as { refunded?: boolean } | null)?.refunded);

  const { data: shift, error: shiftError } = await supabase
    .from('shift_posts')
    .select('*')
    .eq('id', shiftId)
    .eq('clinic_id', clinicId)
    .single();

  if (shiftError) throw shiftError;
  return { shift: shift as ShiftPost, refunded };
}

export async function deleteShiftPost(clinicId: string, shiftId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('shift_posts')
    .delete()
    .eq('id', shiftId)
    .eq('clinic_id', clinicId);

  if (error) throw error;
}

export async function getShiftPostApplicationCount(
  clinicId: string,
  shiftId: string,
): Promise<number> {
  const supabase = getSupabaseClient();

  const { data: shift, error: shiftError } = await supabase
    .from('shift_posts')
    .select('id')
    .eq('id', shiftId)
    .eq('clinic_id', clinicId)
    .maybeSingle();

  if (shiftError) throw shiftError;
  if (!shift) return 0;

  const { count, error } = await supabase
    .from('applications')
    .select('id', { count: 'exact', head: true })
    .eq('shift_post_id', shiftId);

  if (error) throw error;
  return count ?? 0;
}

export async function getClinicDashboardCounts(
  clinicId: string,
  options?: ClinicLocationScopeOptions,
): Promise<ClinicDashboardCounts> {
  const supabase = getSupabaseClient();
  const empty: ClinicDashboardCounts = {
    openRoles: 0,
    fillInsPosted: 0,
    totalApplications: 0,
    newApplications: 0,
    openRolesWeekDelta: 0,
    fillInsWeekDelta: 0,
    applicationsWeekDelta: 0,
  };
  if (isEmptyLocationScope(options?.locationIds)) {
    return empty;
  }

  const weekAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const today = new Date().toISOString().slice(0, 10);

  let liveJobsQuery = supabase
    .from('job_posts')
    .select('id', { count: 'exact', head: true })
    .eq('clinic_id', clinicId)
    .eq('status', 'live');
  let liveJobsWeekQuery = supabase
    .from('job_posts')
    .select('id', { count: 'exact', head: true })
    .eq('clinic_id', clinicId)
    .eq('status', 'live')
    .gte('created_at', weekAgoIso);
  let liveShiftsQuery = supabase
    .from('shift_posts')
    .select('id', { count: 'exact', head: true })
    .eq('clinic_id', clinicId)
    .eq('status', 'live')
    .gte('shift_date', today);
  let liveShiftsWeekQuery = supabase
    .from('shift_posts')
    .select('id', { count: 'exact', head: true })
    .eq('clinic_id', clinicId)
    .eq('status', 'live')
    .gte('shift_date', today)
    .gte('created_at', weekAgoIso);
  let allJobsQuery = supabase.from('job_posts').select('id').eq('clinic_id', clinicId);

  if (isActiveLocationScope(options?.locationIds)) {
    liveJobsQuery = liveJobsQuery.in('location_id', options.locationIds);
    liveJobsWeekQuery = liveJobsWeekQuery.in('location_id', options.locationIds);
    liveShiftsQuery = liveShiftsQuery.in('location_id', options.locationIds);
    liveShiftsWeekQuery = liveShiftsWeekQuery.in('location_id', options.locationIds);
    allJobsQuery = allJobsQuery.in('location_id', options.locationIds);
  }

  const [
    jobsResult,
    jobsWeekResult,
    shiftsResult,
    shiftsWeekResult,
    applicationsResult,
    scopedJobsResult,
  ] = await Promise.all([
    liveJobsQuery,
    liveJobsWeekQuery,
    liveShiftsQuery,
    liveShiftsWeekQuery,
    supabase
      .from('applications')
      .select(
        'id, job_post_id, status, clinic_hidden_at, clinic_attention_at, clinic_last_seen_at, created_at, interview_proposed_at, interview_proposed_by',
      )
      .not('job_post_id', 'is', null)
      .is('clinic_hidden_at', null),
    allJobsQuery,
  ]);

  if (jobsResult.error) throw jobsResult.error;
  if (jobsWeekResult.error) throw jobsWeekResult.error;
  if (shiftsResult.error) throw shiftsResult.error;
  if (shiftsWeekResult.error) throw shiftsWeekResult.error;
  if (applicationsResult.error) throw applicationsResult.error;
  if (scopedJobsResult.error) throw scopedJobsResult.error;

  const jobIds = new Set((scopedJobsResult.data ?? []).map((row) => row.id));

  const clinicApplications =
    applicationsResult.data?.filter(
      (application) =>
        application.job_post_id != null &&
        jobIds.has(application.job_post_id) &&
        !isDecidedApplicationStatus(application.status),
    ) ?? [];

  const totalApplications = clinicApplications.length;
  const newApplications = clinicApplications.filter((application) =>
    isClinicApplicationHighlighted({
      post_type: 'job',
      status: application.status,
      clinic_hidden_at: null,
      clinic_attention_at: application.clinic_attention_at,
      clinic_last_seen_at: application.clinic_last_seen_at,
      interview_proposed_at: application.interview_proposed_at,
      interview_proposed_by: application.interview_proposed_by,
    }),
  ).length;
  const applicationsWeekDelta = clinicApplications.filter(
    (application) =>
      typeof application.created_at === 'string' && application.created_at >= weekAgoIso,
  ).length;

  return {
    openRoles: jobsResult.count ?? 0,
    fillInsPosted: shiftsResult.count ?? 0,
    totalApplications,
    newApplications,
    openRolesWeekDelta: jobsWeekResult.count ?? 0,
    fillInsWeekDelta: shiftsWeekResult.count ?? 0,
    applicationsWeekDelta,
  };
}

export type ClinicSummary = {
  clinic_id: string;
  clinic_name: string;
  city: string | null;
  province: string;
  specialty: string;
  software_used: string[];
  latitude: number | null;
  longitude: number | null;
  logo_storage_path: string | null;
  /** Present on marketplace listing summaries; omit/undefined treated as individual. */
  account_type?: ClinicAccountType;
};

export function isClinicSummaryGroup(
  clinic: Pick<ClinicSummary, 'account_type'> | null | undefined,
): boolean {
  return clinic?.account_type === 'group';
}

export type PostLocationSummary = {
  id: string;
  name: string;
  city: string | null;
  province: string;
  logo_storage_path: string | null;
};

export type LiveJobPost = JobPost & {
  clinic: ClinicSummary;
  location?: PostLocationSummary | null;
  screening_questions: ScreeningQuestion[];
  /** Pro plan: surfaced first in worker browse lists. */
  has_priority_listing: boolean;
};

export type LiveShiftPost = ShiftPost & {
  clinic: ClinicSummary;
  location?: PostLocationSummary | null;
  /** Pro plan: surfaced first in worker browse lists. */
  has_priority_listing: boolean;
};

export type WorkerAppliedShiftClinic = ClinicSummary & {
  address_line1: string | null;
  address_line2: string | null;
  postal_code: string | null;
  phone: string | null;
  contact_name: string | null;
  website: string | null;
  team_size_range: string | null;
};

export type WorkerAppliedShiftPost = ShiftPost & {
  clinic: WorkerAppliedShiftClinic;
  location?: PostLocationSummary | null;
};

export type WorkerDashboardCounts = {
  openRolesInProvince: number;
  openFillInsInProvince: number;
  pendingApplications: number;
};

type ClinicListingSummaryRow = {
  id: string;
  clinic_name: string;
  city: string | null;
  province: string;
  specialty: string;
  software_used: string[] | null;
  latitude: number | null;
  longitude: number | null;
  logo_storage_path: string | null;
  account_type?: string | null;
};

function mapClinicAccountType(value: string | null | undefined): ClinicAccountType {
  return value === 'group' ? 'group' : 'individual';
}

function mapClinicListingSummaryRow(row: ClinicListingSummaryRow): ClinicSummary {
  return {
    clinic_id: row.id,
    clinic_name: row.clinic_name,
    city: row.city,
    province: row.province,
    specialty: row.specialty ?? 'general',
    software_used: row.software_used ?? [],
    latitude: row.latitude,
    longitude: row.longitude,
    logo_storage_path: row.logo_storage_path ?? null,
    account_type: mapClinicAccountType(row.account_type),
  };
}

async function listClinicSummariesInProvince(
  province: string,
): Promise<Map<string, ClinicSummary>> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('list_clinic_listing_summaries', {
    p_province: province,
  });

  if (error) throw error;

  return new Map(
    ((data ?? []) as ClinicListingSummaryRow[]).map((row) => [
      row.id,
      mapClinicListingSummaryRow(row),
    ]),
  );
}

async function getClinicListingSummary(clinicId: string): Promise<ClinicSummary | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('get_clinic_listing_summary', {
    p_clinic_id: clinicId,
  });

  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as ClinicListingSummaryRow | null | undefined;
  if (!row) return null;
  return mapClinicListingSummaryRow(row);
}

function attachClinic<T extends { clinic_id: string | null }>(
  posts: T[],
  clinicMap: Map<string, ClinicSummary>,
): Array<T & { clinic: ClinicSummary }> {
  return posts
    .map((post) => {
      if (!post.clinic_id) return null;
      const clinic = clinicMap.get(post.clinic_id);
      if (!clinic) return null;
      return { ...post, clinic };
    })
    .filter((post): post is T & { clinic: ClinicSummary } => post != null);
}

function clinicSummaryFromSourced(
  post: SourcedListingFields & { id: string },
): ClinicSummary | null {
  const name = post.display_clinic_name?.trim();
  const province = post.display_province?.trim();
  if (!name || !province) return null;
  return {
    clinic_id: post.id,
    clinic_name: name,
    city: post.display_city?.trim() || null,
    province,
    specialty: 'general',
    software_used: [],
    latitude: null,
    longitude: null,
    logo_storage_path: null,
    account_type: 'individual',
  };
}

function attachSourcedClinic<T extends SourcedListingFields & { id: string }>(
  post: T,
): (T & { clinic: ClinicSummary }) | null {
  const clinic = clinicSummaryFromSourced(post);
  if (!clinic) return null;
  return { ...post, clinic };
}

/**
 * Discover rows: sourced listings carry their own display clinic, while clinic-posted
 * rows resolve through the province clinic summaries.
 */
function attachDiscoverClinic<
  T extends SourcedListingFields & { id: string; clinic_id: string | null },
>(posts: T[], clinicMap: Map<string, ClinicSummary>): Array<T & { clinic: ClinicSummary }> {
  return posts
    .map((post) => {
      if (isSourcedListing(post)) return attachSourcedClinic(post);
      const clinic = post.clinic_id ? clinicMap.get(post.clinic_id) : undefined;
      return clinic ? { ...post, clinic } : null;
    })
    .filter((post): post is T & { clinic: ClinicSummary } => post != null);
}

/** Priority listings are removed: no post is featured, whatever the clinic's plan. */
function attachPriorityListing<T extends { clinic_id: string | null }>(
  post: T,
  _planMap: Map<string, ClinicPlan>,
): T & { has_priority_listing: boolean } {
  return {
    ...post,
    has_priority_listing: false,
  };
}

async function fetchPostLocationMap(
  locationIds: Array<string | null | undefined>,
): Promise<Map<string, PostLocationSummary>> {
  const ids = [...new Set(locationIds.filter(Boolean) as string[])];
  if (ids.length === 0) return new Map();

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('clinic_locations')
    .select('id, name, city, province, logo_storage_path')
    .in('id', ids)
    .eq('is_active', true);

  if (error) throw error;

  return new Map(
    (data ?? []).map((row) => [
      row.id as string,
      {
        id: row.id as string,
        name: row.name as string,
        city: (row.city as string | null) ?? null,
        province: row.province as string,
        logo_storage_path: (row.logo_storage_path as string | null) ?? null,
      },
    ]),
  );
}

function attachPostLocation<T extends { location_id?: string | null }>(
  post: T,
  locationMap: Map<string, PostLocationSummary>,
): T & { location: PostLocationSummary | null } {
  const locationId = post.location_id;
  return {
    ...post,
    location: locationId ? (locationMap.get(locationId) ?? null) : null,
  };
}

function sortPostsByClinicPlanPriority<T extends { clinic_id: string | null; created_at?: string }>(
  posts: T[],
  planMap: Map<string, ClinicPlan>,
  secondarySort: (left: T, right: T) => number,
): T[] {
  return [...posts].sort((left, right) => {
    const leftPlan = left.clinic_id ? planMap.get(left.clinic_id) : undefined;
    const rightPlan = right.clinic_id ? planMap.get(right.clinic_id) : undefined;
    const leftPriority = leftPlan === 'pro' || leftPlan === 'group_pro' ? 1 : 0;
    const rightPriority = rightPlan === 'pro' || rightPlan === 'group_pro' ? 1 : 0;
    if (leftPriority !== rightPriority) {
      return rightPriority - leftPriority;
    }
    return secondarySort(left, right);
  });
}

async function listSourcedLiveJobPosts(province: string): Promise<JobPost[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('job_posts')
    .select('*')
    .eq('status', 'live')
    .eq('is_sourced', true)
    .eq('display_province', province)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as JobPost[];
}

async function listSourcedLiveShiftPosts(province: string, today: string): Promise<ShiftPost[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('shift_posts')
    .select('*')
    .eq('status', 'live')
    .eq('is_sourced', true)
    .eq('display_province', province)
    .or(`shift_date.gte.${today},shift_date.is.null`)
    .order('shift_date', { ascending: true, nullsFirst: false });

  if (error) throw error;
  return (data ?? []) as ShiftPost[];
}

export async function listLiveJobPosts(province: string): Promise<LiveJobPost[]> {
  const supabase = getSupabaseClient();
  const clinicMap = await listClinicSummariesInProvince(province);
  const clinicIds = [...clinicMap.keys()];

  const clinicPostsResult =
    clinicIds.length === 0
      ? { data: [] as JobPost[], error: null }
      : await supabase
          .from('job_posts')
          .select('*')
          .eq('status', 'live')
          .in('clinic_id', clinicIds)
          .order('created_at', { ascending: false });

  if (clinicPostsResult.error) throw clinicPostsResult.error;

  const sourcedRows = await listSourcedLiveJobPosts(province);
  const clinicAttached = attachClinic((clinicPostsResult.data ?? []) as JobPost[], clinicMap);
  const sourcedAttached = sourcedRows
    .map((post) => attachSourcedClinic(post))
    .filter((post): post is JobPost & { clinic: ClinicSummary } => post != null);

  const posts = [...clinicAttached, ...sourcedAttached];
  const locationMap = await fetchPostLocationMap(posts.map((post) => post.location_id));
  const planMap = await getClinicPlanMap(
    posts.map((post) => post.clinic_id).filter((id): id is string => Boolean(id)),
  );
  const sortedPosts = sortPostsByClinicPlanPriority(posts, planMap, (left, right) =>
    right.created_at.localeCompare(left.created_at),
  );
  return sortedPosts.map((post) =>
    attachPriorityListing(
      attachPostLocation({ ...post, screening_questions: [] }, locationMap),
      planMap,
    ),
  );
}

export async function listLiveShiftPosts(province: string): Promise<LiveShiftPost[]> {
  const supabase = getSupabaseClient();
  const clinicMap = await listClinicSummariesInProvince(province);
  const clinicIds = [...clinicMap.keys()];
  const today = new Date().toISOString().slice(0, 10);

  const clinicPostsResult =
    clinicIds.length === 0
      ? { data: [] as ShiftPost[], error: null }
      : await supabase
          .from('shift_posts')
          .select('*')
          .eq('status', 'live')
          .in('clinic_id', clinicIds)
          .gte('shift_date', today)
          .order('shift_date', { ascending: true });

  if (clinicPostsResult.error) throw clinicPostsResult.error;

  const sourcedRows = await listSourcedLiveShiftPosts(province, today);
  const clinicAttached = attachClinic((clinicPostsResult.data ?? []) as ShiftPost[], clinicMap);
  const sourcedAttached = sourcedRows
    .map((post) => attachSourcedClinic(post))
    .filter((post): post is ShiftPost & { clinic: ClinicSummary } => post != null);

  const posts = [...clinicAttached, ...sourcedAttached];
  const locationMap = await fetchPostLocationMap(posts.map((post) => post.location_id));
  const planMap = await getClinicPlanMap(
    posts.map((post) => post.clinic_id).filter((id): id is string => Boolean(id)),
  );
  return sortPostsByClinicPlanPriority(posts, planMap, (left, right) => {
    const dateCompare = (left.shift_date ?? '\uffff').localeCompare(right.shift_date ?? '\uffff');
    if (dateCompare !== 0) return dateCompare;
    return left.created_at.localeCompare(right.created_at);
  }).map((post) => attachPriorityListing(attachPostLocation(post, locationMap), planMap));
}

/**
 * Live shifts matching the worker’s roles (mirrors notify fill-in recipient logic).
 * Schedule / available-days are not used — SMS and badges filter by role only.
 * `availabilityDaySet` is accepted for call-site compatibility and ignored.
 */
export async function getMatchingLiveShiftPosts(
  province: string,
  roleTypes: string[] | null,
  _availabilityDaySet?: number[],
): Promise<LiveShiftPost[]> {
  if (!roleTypes?.length) {
    return [];
  }

  const roleSet = new Set(roleTypes);
  const liveShifts = await listLiveShiftPosts(province);
  return liveShifts.filter((shift) => roleSet.has(shift.role_type));
}

export async function getWorkerSeenShiftPostIds(workerId: string): Promise<Set<string>> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('worker_shift_post_views')
    .select('shift_post_id')
    .eq('worker_id', workerId);

  if (error) throw error;

  return new Set(
    (data ?? [])
      .map((row) => row.shift_post_id)
      .filter((id): id is string => typeof id === 'string'),
  );
}

export async function markShiftPostsSeenByWorker(shiftPostIds: string[]): Promise<void> {
  if (shiftPostIds.length === 0) return;

  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc('mark_shift_posts_seen_by_worker', {
    shift_post_ids: shiftPostIds,
  });

  if (error) throw error;
}

function isViewerOwnClinicPost(
  post: { clinic_id: string | null; organization_id?: string | null },
  viewerClinicId: string,
): boolean {
  return post.clinic_id === viewerClinicId || post.organization_id === viewerClinicId;
}

async function hydrateLiveJobPost(data: JobPost): Promise<LiveJobPost | null> {
  const clinic = isSourcedListing(data)
    ? clinicSummaryFromSourced(data)
    : data.clinic_id
      ? await getClinicListingSummary(data.clinic_id)
      : null;
  if (!clinic) return null;

  let screeningQuestions: ScreeningQuestion[] = [];
  if (data.screening_enabled && !isSourcedListing(data)) {
    try {
      screeningQuestions = await getJobPostScreeningQuestions(data.id, {
        province: clinic.province,
      });
    } catch {
      screeningQuestions = [];
    }
  }

  const planMap = await getClinicPlanMap(data.clinic_id ? [data.clinic_id] : []);
  const locationMap = await fetchPostLocationMap([data.location_id]);
  const base = attachPostLocation(
    {
      ...data,
      clinic,
      screening_questions: screeningQuestions,
    },
    locationMap,
  );
  return attachPriorityListing(base, planMap);
}

async function hydrateLiveShiftPost(data: ShiftPost): Promise<LiveShiftPost | null> {
  const clinic = isSourcedListing(data)
    ? clinicSummaryFromSourced(data)
    : data.clinic_id
      ? await getClinicListingSummary(data.clinic_id)
      : null;
  if (!clinic) return null;

  const planMap = await getClinicPlanMap(data.clinic_id ? [data.clinic_id] : []);
  const locationMap = await fetchPostLocationMap([data.location_id]);
  const base = attachPostLocation(
    {
      ...data,
      clinic,
    },
    locationMap,
  );
  return attachPriorityListing(base, planMap);
}

function firstRpcRow<T>(data: T | T[] | null | undefined): T | null {
  if (data == null) return null;
  return (Array.isArray(data) ? data[0] : data) ?? null;
}

export async function getLiveJobPost(jobId: string): Promise<LiveJobPost | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('job_posts')
    .select('*')
    .eq('id', jobId)
    .eq('status', 'live')
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  return hydrateLiveJobPost(data as JobPost);
}

export async function getLiveShiftPost(shiftId: string): Promise<LiveShiftPost | null> {
  const supabase = getSupabaseClient();
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from('shift_posts')
    .select('*')
    .eq('id', shiftId)
    .eq('status', 'live')
    .or(`shift_date.gte.${today},and(shift_date.is.null,is_sourced.eq.true)`)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  return hydrateLiveShiftPost(data as ShiftPost);
}

export async function listClinicDiscoverJobPosts(
  province: string,
  viewerClinicId: string,
): Promise<LiveJobPost[]> {
  const supabase = getSupabaseClient();
  const clinicMap = await listClinicSummariesInProvince(province);
  const { data, error } = await supabase.rpc('list_clinic_discover_job_posts', {
    p_province: province,
  });

  if (error) throwWithMessage(error, 'Could not load discover.');
  const posts = attachDiscoverClinic((data ?? []) as JobPost[], clinicMap).filter(
    (job) => !isViewerOwnClinicPost(job, viewerClinicId),
  );
  const locationMap = await fetchPostLocationMap(posts.map((post) => post.location_id));
  // Priority listings are removed, so order by recency only (no plan-based boost).
  return [...posts]
    .sort((left, right) => right.created_at.localeCompare(left.created_at))
    .map((post) => ({
      ...attachPostLocation({ ...post, screening_questions: [] }, locationMap),
      has_priority_listing: false,
    }));
}

export async function listClinicDiscoverShiftPosts(
  province: string,
  viewerClinicId: string,
): Promise<LiveShiftPost[]> {
  const supabase = getSupabaseClient();
  const clinicMap = await listClinicSummariesInProvince(province);
  const { data, error } = await supabase.rpc('list_clinic_discover_shift_posts', {
    p_province: province,
  });

  if (error) throwWithMessage(error, 'Could not load discover.');
  const posts = attachDiscoverClinic((data ?? []) as ShiftPost[], clinicMap).filter(
    (shift) => !isViewerOwnClinicPost(shift, viewerClinicId),
  );
  const locationMap = await fetchPostLocationMap(posts.map((post) => post.location_id));
  // Priority listings are removed, so order by date only (no plan-based boost).
  return [...posts]
    .sort((left, right) => {
      const dateCompare = (left.shift_date ?? '\uffff').localeCompare(right.shift_date ?? '\uffff');
      if (dateCompare !== 0) return dateCompare;
      return left.created_at.localeCompare(right.created_at);
    })
    .map((post) => ({
      ...attachPostLocation(post, locationMap),
      has_priority_listing: false,
    }));
}

export async function getClinicDiscoverJobPost(
  jobId: string,
  viewerClinicId: string,
): Promise<LiveJobPost | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('get_clinic_discover_job_post', {
    p_job_id: jobId,
  });

  if (error) throwWithMessage(error, 'Could not load role.');
  const row = firstRpcRow(data as JobPost | JobPost[] | null);
  if (!row || isViewerOwnClinicPost(row, viewerClinicId)) return null;
  return hydrateLiveJobPost(row);
}

export async function getClinicDiscoverShiftPost(
  shiftId: string,
  viewerClinicId: string,
): Promise<LiveShiftPost | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('get_clinic_discover_shift_post', {
    p_shift_id: shiftId,
  });

  if (error) throwWithMessage(error, 'Could not load fill-in.');
  const row = firstRpcRow(data as ShiftPost | ShiftPost[] | null);
  if (!row || isViewerOwnClinicPost(row, viewerClinicId)) return null;
  return hydrateLiveShiftPost(row);
}

export async function getWorkerAppliedShiftPost(
  shiftId: string,
): Promise<WorkerAppliedShiftPost | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('shift_posts')
    .select('*')
    .eq('id', shiftId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  if (!data.clinic_id) return null;

  const { data: clinic, error: clinicError } = await supabase
    .from('clinic_profiles')
    .select(
      'id, clinic_name, city, province, specialty, software_used, latitude, longitude, logo_storage_path, address_line1, address_line2, postal_code, phone, contact_name, website, team_size_range',
    )
    .eq('id', data.clinic_id)
    .maybeSingle();

  if (clinicError) throw clinicError;
  if (!clinic) return null;

  const locationMap = await fetchPostLocationMap([(data as ShiftPost).location_id]);
  const base = attachPostLocation(data as ShiftPost, locationMap);

  return {
    ...base,
    clinic: {
      clinic_id: clinic.id,
      clinic_name: clinic.clinic_name,
      city: clinic.city,
      province: clinic.province,
      specialty: clinic.specialty,
      software_used: clinic.software_used ?? [],
      latitude: clinic.latitude,
      longitude: clinic.longitude,
      logo_storage_path: clinic.logo_storage_path ?? null,
      address_line1: clinic.address_line1 ?? null,
      address_line2: clinic.address_line2 ?? null,
      postal_code: clinic.postal_code ?? null,
      phone: clinic.phone ?? null,
      contact_name: clinic.contact_name ?? null,
      website: clinic.website ?? null,
      team_size_range: clinic.team_size_range ?? null,
    },
  };
}

export async function getWorkerDashboardCounts(
  workerId: string,
  province: string,
): Promise<WorkerDashboardCounts> {
  const [jobs, shifts, applicationsResult] = await Promise.all([
    listLiveJobPosts(province),
    listLiveShiftPosts(province),
    getSupabaseClient()
      .from('applications')
      .select('id, status, job_post_id, shift_post_id, worker_hidden_at')
      .eq('worker_id', workerId),
  ]);

  if (applicationsResult.error) throw applicationsResult.error;

  const visibleJobApplications =
    applicationsResult.data?.filter(
      (row) => row.job_post_id && !row.worker_hidden_at,
    ) ?? [];

  let pendingApplications = 0;

  if (visibleJobApplications.length > 0) {
    const jobIds = visibleJobApplications
      .map((row) => row.job_post_id)
      .filter(Boolean) as string[];

    const { data: jobPosts, error: jobPostsError } = await getSupabaseClient()
      .from('job_posts')
      .select('id, status')
      .in('id', jobIds);

    if (jobPostsError) throw jobPostsError;

    const postStatusById = new Map((jobPosts ?? []).map((job) => [job.id, job.status]));

    pendingApplications = visibleJobApplications.filter((row) =>
      isWorkerJobApplicationPipelineActive({
        status: row.status,
        post_status: postStatusById.get(row.job_post_id!),
      }),
    ).length;
  }

  return {
    openRolesInProvince: jobs.length,
    openFillInsInProvince: shifts.length,
    pendingApplications,
  };
}

export type PublicListingKind = 'shift' | 'job';

export type PublicListingBase = {
  kind: PublicListingKind;
  id: string;
  status: 'live';
  is_sourced: boolean;
  role_type: RoleType;
  clinic_name: string;
  city: string | null;
  province: string | null;
  description: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  external_url: string | null;
};

export type PublicShiftListing = PublicListingBase & {
  kind: 'shift';
  shift_date: string | null;
  start_time: string | null;
  end_time: string | null;
  hours_tbd: boolean;
  compensation: string | null;
  urgency: ShiftUrgency | null;
};

export type PublicJobListing = PublicListingBase & {
  kind: 'job';
  title: string;
  employment_type: EmploymentType;
  wage_range: string | null;
  schedule: string | null;
  specialty: string | null;
  start_date: string | null;
  benefits: string | null;
};

export type PublicListing = PublicShiftListing | PublicJobListing;

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function mapPublicListing(raw: Record<string, unknown>): PublicListing | null {
  const kind = raw.kind;
  const id = typeof raw.id === 'string' ? raw.id : null;
  if (!id || (kind !== 'shift' && kind !== 'job')) return null;

  const base = {
    id,
    status: 'live' as const,
    is_sourced: raw.is_sourced === true,
    role_type: (typeof raw.role_type === 'string' ? raw.role_type : 'other') as RoleType,
    clinic_name:
      (typeof raw.clinic_name === 'string' && raw.clinic_name.trim()) || 'Clinic',
    city: asNullableString(raw.city),
    province: asNullableString(raw.province),
    description: asNullableString(raw.description),
    contact_phone: asNullableString(raw.contact_phone),
    contact_email: asNullableString(raw.contact_email),
    external_url: asNullableString(raw.external_url),
  };

  if (kind === 'shift') {
    return {
      ...base,
      kind: 'shift',
      shift_date: asNullableString(raw.shift_date),
      start_time: asNullableString(raw.start_time),
      end_time: asNullableString(raw.end_time),
      hours_tbd: raw.hours_tbd === true,
      compensation: asNullableString(raw.compensation),
      urgency: (asNullableString(raw.urgency) as ShiftUrgency | null) ?? null,
    };
  }

  return {
    ...base,
    kind: 'job',
    title: (typeof raw.title === 'string' && raw.title.trim()) || 'Role',
    employment_type: (typeof raw.employment_type === 'string'
      ? raw.employment_type
      : 'permanent') as EmploymentType,
    wage_range: asNullableString(raw.wage_range),
    schedule: asNullableString(raw.schedule),
    specialty: asNullableString(raw.specialty),
    start_date: asNullableString(raw.start_date),
    benefits: asNullableString(raw.benefits),
  };
}

/** Live listing preview for public SMS / share links (anon-safe columns only). */
export async function getPublicListing(
  kind: PublicListingKind,
  id: string,
): Promise<PublicListing | null> {
  const trimmed = id.trim();
  if (!trimmed) return null;

  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('get_public_listing', {
    p_kind: kind,
    p_id: trimmed,
  });

  if (error) throw error;
  if (data == null) return null;

  const raw =
    typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  if (!raw) return null;
  return mapPublicListing(raw);
}
