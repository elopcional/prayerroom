
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Our Little World - Prayer Room Supabase project
const SUPABASE_URL = "https://duqdyxkgnssfkztwfxse.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
    "sb_publishable_LJSXGEReOslu4yXwnzgWag_AYb8G8Pu";

// Check configuration
if (!SUPABASE_PUBLISHABLE_KEY) {
    console.error("Supabase publishable key is missing!");
}

// Create Supabase client
export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);

console.log("Supabase client initialized successfully.");
