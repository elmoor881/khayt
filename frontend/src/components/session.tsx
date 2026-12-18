"use client";
// ====== سياق الجلسة — يغذي كل الصفحات المحمية ======
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "@/lib/client";

export interface SessionUser {
  id: string;
  email: string;
  full_name: string;
  user_type: "WORKER" | "EMPLOYER" | "SERVICE_PROVIDER" | "ADMIN";
  status: string;
  active_org_id: string | null;
}

export interface Membership {
  member_id: string;
  organization_id: string;
  org_name: string;
  org_type: string;
  role: string;
  can_message: number;
}

interface SessionState {
  user: SessionUser | null;
  memberships: Membership[];
  loading: boolean;
  refresh: () => Promise<void>;
  switchOrg: (orgId: string) => Promise<void>;
}

const Ctx = createContext<SessionState>({
  user: null, memberships: [], loading: true,
  refresh: async () => {}, switchOrg: async () => {},
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const d = await api.get<{ user: SessionUser | null; memberships: Membership[] }>("/auth/me");
      setUser(d.user);
      setMemberships(d.memberships || []);
    } catch {
      setUser(null);
      setMemberships([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const switchOrg = useCallback(async (orgId: string) => {
    await api.post("/auth/switch-org", { organization_id: orgId });
    await refresh();
  }, [refresh]);

  useEffect(() => { refresh(); }, [refresh]);

  return <Ctx.Provider value={{ user, memberships, loading, refresh, switchOrg }}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);
