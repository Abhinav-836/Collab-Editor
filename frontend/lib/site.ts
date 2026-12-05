/** Public site address, used for the sitemap and absolute link previews. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://collab-editor-ruby-beta.vercel.app').replace(/\/+$/, '');

/**
 * Address used in copied invite links. kvcollab.vercel.app is set up in Vercel
 * (Settings → Domains) as a 308 redirect to the main address, so the link is
 * short but the app, its API calls and CORS stay on the main domain.
 * Set NEXT_PUBLIC_SHORT_URL to change it.
 */
export const SHORT_URL = (process.env.NEXT_PUBLIC_SHORT_URL || 'https://kvcollab.vercel.app').replace(/\/+$/, '');
