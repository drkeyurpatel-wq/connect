/**
 * The Supabase project address and publishable key. Both are public by design (they ship to every browser and sit in
 * .env.example). Environment variables win; these fall back so a preview without them still works. Secrets never go here.
 */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://yqyfmnemvedpqnkfraro.supabase.co';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_A6RAsGDwzLH8vPNiOlb8KA_wY8wg5xW';
