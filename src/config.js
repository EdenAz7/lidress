// Supabase project connection (public values: URL + publishable key)
export const SUPABASE_URL = 'https://tbqlrlnftwwufwmdmybt.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_9FcztmLWoPzxOb4fH9AFBQ_CpwECBVI';

// Sign-in with Google. Turn on after setting up the Google provider in Supabase
// (Authentication → Sign In / Providers → Google). Until then the button stays hidden.
export const GOOGLE_LOGIN = true;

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
// Eden will send these two. While empty, the icon is shown with "soon" and no link.
export const TIKTOK_URL = '';
export const FACEBOOK_URL = '';
