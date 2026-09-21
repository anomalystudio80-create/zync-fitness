import "react-native-url-polyfill/auto";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";

import type { Database } from "@/types/database";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

/**
 * The whole app runs against an offline mock backend until real credentials
 * land in `.env`. Nothing else in the codebase needs to know which mode we are
 * in — `services/database.ts` routes on this flag.
 */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export type TypedSupabaseClient = SupabaseClient<Database>;

let client: TypedSupabaseClient | null = null;

export function getSupabase(): TypedSupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error(
      "Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and " +
        "EXPO_PUBLIC_SUPABASE_ANON_KEY in .env, then restart with `npx expo start --clear`.",
    );
  }

  if (!client) {
    client = createClient<Database>(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        storage: AsyncStorage,
        persistSession: true,
        autoRefreshToken: true,
        // Only relevant for OAuth redirects in a browser tab.
        detectSessionInUrl: Platform.OS === "web",
      },
    });

    startAutoRefreshBridge(client);
  }

  return client;
}

/**
 * Supabase cannot refresh tokens while the JS runtime is suspended, so we tie
 * its refresh timer to app foreground state (recommended for React Native).
 */
function startAutoRefreshBridge(instance: TypedSupabaseClient) {
  if (Platform.OS === "web") return;

  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      void instance.auth.startAutoRefresh();
    } else {
      void instance.auth.stopAutoRefresh();
    }
  });
}
