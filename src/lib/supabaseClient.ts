import { getLocale, t } from "../i18n";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "./database.types";
import {
  validateSupabaseEnvironment,
  type AppEnvironment,
} from "./environment";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as
  | string
  | undefined;
const defaultEnvironment =
  import.meta.env.MODE === "remote"
    ? "remote"
    : import.meta.env.MODE === "production"
      ? "production"
      : "local";
export const appEnvironment = (import.meta.env.VITE_APP_ENV ??
  defaultEnvironment) as AppEnvironment;
export const supabaseConfigurationError =
  validateSupabaseEnvironment(appEnvironment, supabaseUrl) ??
  (!supabaseAnonKey ? t("env.errAnonKey") : null);

export const supabase =
  !supabaseConfigurationError && supabaseUrl && supabaseAnonKey
    ? createClient<Database>(supabaseUrl, supabaseAnonKey)
    : null;

export function supabaseEstaConfigurado() {
  return Boolean(supabase);
}

export function createRecoveryClient() {
  if (!supabase || !supabaseUrl || !supabaseAnonKey) return null;
  return createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: {
      storageKey: "lab-manager-password-recovery",
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
