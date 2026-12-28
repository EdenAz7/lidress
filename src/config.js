// Supabase project connection (public values: URL + publishable key)
export const SUPABASE_URL = 'https://tbqlrlnftwwufwmdmybt.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_9FcztmLWoPzxOb4fH9AFBQ_CpwECBVI';

// Sign-in with Google. Turn on after setting up the Google provider in Supabase
// (Authentication → Sign In / Providers → Google). Until then the button stays hidden.
export const GOOGLE_LOGIN = true;
// The client ID of LiDress in Google Cloud (not a secret). With it the site asks Google by itself, and Google shows
// li-dress.com (src/lib/google.js). Empty = through Supabase, and then Google shows the project's supabase.co address.
export const GOOGLE_CLIENT_ID = '583618352925-efispmgn498p3o8jcsvscu3sv6eeclll.apps.googleusercontent.com';

// Store links for the apps, once they are published. Until then the site offers to install itself
// on the phone's home screen (it works like an app: its own icon, full screen, notifications later).
export const APP_STORE_URL = '';
export const PLAY_STORE_URL = '';

// Google Analytics: the measurement ID of the site ("G-…", not a secret). While empty, nothing is measured
// and visitors are not asked about cookies. In Google's settings of the site "Enhanced measurement" must be off.
export const GA_ID = 'G-L0JV4SM2RV';

// The addresses of the site. Support: help for women who already use the site. Contact: everybody else (the contact
// form). Automatic emails leave from no-reply@li-dress.com (supabase/functions/send-email, and Supabase's own
// sign-in emails).
export const SUPPORT_EMAIL = 'support@li-dress.com';
export const CONTACT_EMAIL = 'contact@li-dress.com';
// Social links, shown in the footer, the profile and the support page.
export const INSTAGRAM_URL = 'https://www.instagram.com/lidress.showroom';
// An empty address: the icon is shown with "soon" and no link. Eden will send the TikTok one.
export const TIKTOK_URL = '';
export const FACEBOOK_URL = 'https://www.facebook.com/profile.php?id=61598184509672';
