import { redirect } from 'next/navigation';

export default function Home() {
  // The web app is the poster dashboard + admin panel. Workers use the mobile
  // apps or USSD, so there is no worker landing page here.
  redirect('/jobs');
}
