export type PayUnit = 'hour' | 'shift' | 'task';
export type JobStatus = 'open' | 'filled' | 'in_progress' | 'completed' | 'cancelled';
export type ApplicationStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn';
export type Channel = 'android' | 'ios' | 'web' | 'ussd' | 'agent';

export type Job = {
  id: string;
  poster_id: string;
  title: string;
  category: string;
  description: string | null;
  pay_amount_pesewas: number;
  pay_unit: PayUnit;
  area: string;
  landmark: string | null;
  gps_address: string | null;
  starts_at: Date;
  duration_minutes: number | null;
  slots: number;
  requirements: string | null;
  requires_verified_worker: boolean;
  status: JobStatus;
  short_code: string;
  created_at: Date;
  updated_at: Date;
};

export type Application = {
  id: string;
  job_id: string;
  worker_id: string;
  status: ApplicationStatus;
  channel: Channel;
  message: string | null;
  created_at: Date;
  updated_at: Date;
};

/** Frozen snapshot of the terms at acceptance. Never derived from the job later. */
export type Agreement = {
  id: string;
  job_id: string;
  application_id: string;
  worker_id: string;
  poster_id: string;
  job_title: string;
  short_code: string;
  pay_amount_pesewas: number;
  pay_unit: PayUnit;
  starts_at: Date;
  duration_minutes: number | null;
  location_text: string;
  accepted_at: Date;
};
