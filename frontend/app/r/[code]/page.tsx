import { redirect } from 'next/navigation';
import { ROOM_ID_RE } from '@/lib/userName';

/** Short invite link: /r/abc12345 → /room/abc12345 */
export default async function ShortInvite({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const id = decodeURIComponent(code || '');
  redirect(ROOM_ID_RE.test(id) ? `/room/${encodeURIComponent(id)}` : '/');
}
