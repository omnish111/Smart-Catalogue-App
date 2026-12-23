"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  HardDrive,
  LogOut,
  Menu,
  Package,
  PlusCircle,
  User as UserIcon,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useHealth } from "@/components/providers/health-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, getInitials } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/products", label: "Catalogue", icon: Package },
  { href: "/products/new", label: "New product", icon: PlusCircle },
  { href: "/users", label: "Users", icon: Users, adminOnly: true },
  { href: "/profile", label: "Profile", icon: UserIcon },
];

function getPageTitle(pathname: string): string {
  if (pathname === "/products") return "Catalogue";
  if (pathname === "/products/new") return "New product";
  if (pathname.startsWith("/products/") && pathname.endsWith("/edit")) {
    return "Edit product";
  }
  if (pathname.startsWith("/products/")) return "Product details";
  if (pathname.startsWith("/users")) return "User management";
  if (pathname.startsWith("/profile")) return "Profile";
  return "Catalogue";
}

function SidebarContent({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  const { user, isAdmin, logout } = useAuth();
  const router = useRouter();
  const [signOutOpen, setSignOutOpen] = React.useState(false);
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await logout();
      setSignOutOpen(false);
      router.replace("/login");
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* Brand */}
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-sidebar-border px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
          <Package className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-semibold leading-tight text-foreground">
            Atelier Catalogue
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            Commerce admin
          </p>
        </div>
      </div>

      {/* Navigation */}
      <nav aria-label="Main navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/products"
              ? pathname === "/products" ||
                (pathname.startsWith("/products/") && pathname !== "/products/new")
              : pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* User profile footer */}
      <div className="border-t border-sidebar-border p-3">
        <div className="flex items-center gap-2.5 rounded-lg p-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
            {getInitials(user?.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">
              {user?.name || "Account"}
            </p>
            <div className="flex items-center gap-1.5">
              <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
            </div>
          </div>
          <AlertDialog open={signOutOpen} onOpenChange={setSignOutOpen}>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Sign out"
                title="Sign out"
                className="shrink-0 text-muted-foreground hover:text-destructive"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Sign out?</AlertDialogTitle>
                <AlertDialogDescription>
                  Are you sure you want to sign out of your account? You will need to sign in again to access the catalogue.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isSigningOut}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  disabled={isSigningOut}
                  className={buttonVariants({ variant: "destructive" })}
                  onClick={(e) => {
                    e.preventDefault();
                    void handleSignOut();
                  }}
                >
                  {isSigningOut ? "Signing out..." : "Sign out"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const { health, isReachable } = useHealth();
  const [mobileMenuPath, setMobileMenuPath] = React.useState<string | null>(null);
  const mobileOpen = mobileMenuPath === pathname;

  React.useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
  }, [isLoading, user, router]);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen bg-background">
        <div className="hidden w-64 shrink-0 border-r border-border bg-sidebar lg:block p-5 space-y-4">
          <Skeleton className="h-9 w-40" />
          <div className="space-y-2 pt-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>
        <div className="flex-1 p-6 space-y-6">
          <Skeleton className="h-10 w-56" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  const pageTitle = getPageTitle(pathname);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-sidebar-border lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <SidebarContent pathname={pathname} />
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => setMobileMenuPath(null)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-sidebar-border shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuPath(null)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-4 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent pathname={pathname} onNavigate={() => setMobileMenuPath(null)} />
          </div>
        </div>
      ) : null}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileMenuPath(pathname)}
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </Button>
            <span className="truncate font-display text-base font-semibold text-foreground">
              {pageTitle}
            </span>
            {user.role === "admin" ? (
              <Badge variant="indigo" className="hidden sm:inline-flex">
                Admin
              </Badge>
            ) : null}
          </div>

          <div className="flex items-center gap-2.5">
            {health ? (
              <Badge
                variant={health.storageProvider === "imagekit" ? "studio" : "secondary"}
                className="hidden sm:inline-flex"
              >
                <HardDrive className="h-3 w-3" aria-hidden="true" />
                {health.storageProvider === "imagekit" ? "ImageKit" : "Local"}
              </Badge>
            ) : !isReachable ? (
              <Badge variant="destructive" className="hidden sm:inline-flex">
                Offline
              </Badge>
            ) : null}
            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
