import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./lib/api";
import type { Agent, PublicConfig, VaSession } from "./types";

type AuthState = {
  agent: Agent | null;
  va: VaSession | null;
  config: PublicConfig | null;
  loading: boolean;
  refresh: () => Promise<void>;
  setAgent: (agent: Agent | null) => void;
  setVa: (va: VaSession | null) => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [agent, setAgentState] = useState<Agent | null>(null);
  const [va, setVaState] = useState<VaSession | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [loading, setLoading] = useState(true);

  function setAgent(next: Agent | null) {
    setAgentState(next);
    if (next) setVaState(null);
  }

  function setVa(next: VaSession | null) {
    setVaState(next);
    if (next) setAgentState(null);
  }

  async function refresh() {
    const [nextConfig, me] = await Promise.all([
      api<PublicConfig>("/api/config"),
      api<{ agent: Agent | null; va?: VaSession | null }>("/api/me"),
    ]);
    setConfig(nextConfig);
    setAgentState(me.agent);
    setVaState(me.va ?? null);
  }

  useEffect(() => {
    refresh()
      .catch(() => {
        setAgentState(null);
        setVaState(null);
      })
      .finally(() => setLoading(false));
  }, []);

  return <AuthContext.Provider value={{ agent, va, config, loading, refresh, setAgent, setVa }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
