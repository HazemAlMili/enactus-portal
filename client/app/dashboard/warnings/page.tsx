import { redirect } from 'next/navigation';

export default function WarningsRedirectPage() {
  redirect('/dashboard/admin/warnings');
}
