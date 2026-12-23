"use client";

import * as React from "react";
import { healthApi } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";

interface HealthContextValue {
  health: HealthResponse | null;
  isLoading: boolean;
  isReachable: boolean;
  refreshHealth: () => Promise<void>;
}

const HealthContext = React.createContext<HealthContextValue | null>(null);

export function HealthProvider({ children }: { children: React.ReactNode }) {
  const [health, setHealth] = React.useState<HealthResponse | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isReachable, setIsReachable] = React.useState(true);

  const refreshHealth = React.useCallback(async () => {
    try {
      const data = await healthApi.get(true);
      setHealth(data);
      setIsReachable(true);
    } catch {
      setHealth(null);
      setIsReachable(false);
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    healthApi
      .get(true)
      .then((data) => {
        if (!active) return;
        setHealth(data);
        setIsReachable(true);
      })
      .catch(() => {
        if (!active) return;
        setHealth(null);
        setIsReachable(false);
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const value = React.useMemo<HealthContextValue>(
    () => ({
      health,
      isLoading,
      isReachable,
      refreshHealth,
    }),
    [health, isLoading, isReachable, refreshHealth]
  );

  return <HealthContext.Provider value={value}>{children}</HealthContext.Provider>;
}

export function useHealth(): HealthContextValue {
  const ctx = React.useContext(HealthContext);
  if (!ctx) {
    throw new Error("useHealth must be used inside <HealthProvider>.");
  }
  return ctx;
}
