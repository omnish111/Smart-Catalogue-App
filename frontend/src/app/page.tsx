"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Package } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (isLoading) return;
    router.replace(user ? "/products" : "/login");
  }, [isLoading, user, router]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
        <Package className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h1 className="font-display text-lg font-semibold text-foreground">
          Atelier Catalogue
        </h1>
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Preparing your workspace...
        </p>
      </div>
    </div>
  );
}
