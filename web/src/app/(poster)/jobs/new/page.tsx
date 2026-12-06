import { JobForm } from './JobForm';

export const metadata = { title: 'Post a job — WERK' };

export default function NewJobPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Post a job</h1>
      <p className="mb-6 mt-1 text-sm text-gray-600">
        Workers nearby will see this straight away, including on USSD.
      </p>
      <JobForm />
    </>
  );
}
