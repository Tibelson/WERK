/**
 * Public API of the JOBS module.
 *
 * This file is the module's entire surface: nothing outside `modules/jobs/**`
 * may import anything else from it, and no other module may touch the `jobs`,
 * `applications` or `agreements` tables (rules/backend-modules.md, enforced by
 * `npm run lint:boundaries`).
 */

export { postJob, type PostJobInput } from './use-cases/post-job.ts';
export { applyToJob, type ApplyToJobInput } from './use-cases/apply-to-job.ts';
export { acceptApplicant, type AcceptApplicantInput } from './use-cases/accept-applicant.ts';
export {
  rejectApplicant,
  withdrawApplication,
  type DecideApplicationInput,
} from './use-cases/decide-application.ts';

export type { Job, Application, Agreement, PayUnit, JobStatus, ApplicationStatus } from './types.ts';

// Reads other modules and channels are allowed to perform. Deliberately
// narrow: a query that is not here does not exist outside this module.
export {
  findJob as getJob,
  findJobByShortCode as getJobByShortCode,
  findAgreement as getAgreement,
  findAgreementByApplication as getAgreementByApplication,
  findApplication as getApplication,
  browseJobs,
  listJobsByPoster,
  listApplicationsForJob,
  listApplicationsForWorker,
  listAgreementsForUser,
  listReminderCandidates,
  countAccepted,
  // Change feed for GET /v1/sync/changes.
  listJobsChanged,
  listApplicationsChanged,
  listAgreementsChanged,
  listAgreementIdsForUser,
  releaseUserWork,
  type FeedPosition,
  type WithPosition,
} from './repo.ts';
