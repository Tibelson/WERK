import { JobForm } from './JobForm';

export const metadata = { title: 'Post a job — WERK' };

export default function NewJobPage() {
  return (
    <>
      <h1 className="display text-2xl">Post a job</h1>
      <p className="mb-6 mt-1 text-sm text-muted">
        Workers nearby will see this straight away, including on USSD.
      </p>
      <JobForm />
    </>
  );
}
