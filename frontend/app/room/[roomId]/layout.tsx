import type { Metadata } from 'next';

/** Link preview for a shared room, so the chat card says it's an invite. */
export async function generateMetadata({ params }: { params: Promise<{ roomId: string }> }): Promise<Metadata> {
  const { roomId } = await params;
  const code = decodeURIComponent(roomId || '').slice(0, 64);
  const title = `Join room ${code}`;
  const description = 'You’re invited to write code together, live in the same file. No sign-up.';
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title: `${title} · Collab Editor`, description, type: 'website' },
    twitter: { card: 'summary_large_image', title: `${title} · Collab Editor`, description }
  };
}

export default function RoomLayout({ children }: { children: React.ReactNode }) {
  return children;
}
