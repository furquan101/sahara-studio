import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export type SahraUser = {
  id: string;
  displayName: string;
  email: string;
  fullName: string | null;
};

type SupabaseConfig = {
  url: string;
  publishableKey: string;
};

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim();
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

export async function getSupabaseUser(): Promise<SahraUser | null> {
  const config = getSupabaseConfig();
  if (!config) return null;

  const cookieStore = await cookies();
  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (entries) => {
        try {
          entries.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Reading an existing session in a Server Component can expose a
          // read-only cookie store. The callback route performs cookie writes.
        }
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return null;

  const fullName = readFullName(user.user_metadata);
  return {
    id: user.id,
    displayName: fullName ?? user.email,
    email: user.email,
    fullName,
  };
}

function readFullName(metadata: Record<string, unknown> | undefined): string | null {
  if (!metadata) return null;
  for (const key of ["full_name", "name", "display_name"]) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}
