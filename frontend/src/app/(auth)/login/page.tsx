"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Package,
  Sparkles,
  Wand2,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginSchema, type LoginFormValues } from "@/lib/schemas";

export default function LoginPage() {
  const { user, isLoading: authLoading, login } = useAuth();
  const router = useRouter();
  const [showPassword, setShowPassword] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  React.useEffect(() => {
    if (!authLoading && user) {
      router.replace("/products");
    }
  }, [authLoading, user, router]);

  const onSubmit = async (values: LoginFormValues) => {
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await login(values.email, values.password);
      router.replace("/products");
    } catch (err: unknown) {
      const apiErr = err as { message?: string };
      setSubmitError(apiErr?.message || "Invalid email or password.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const { errors } = form.formState;

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>

      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-border bg-card shadow-lg lg:grid-cols-12">
        {/* Left editorial panel */}
        <div className="flex flex-col justify-between bg-slate-900 p-8 text-slate-100 lg:col-span-5 lg:p-10 dark:border-r dark:border-border dark:bg-slate-950">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500 text-white shadow-sm">
              <Package className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-display text-sm font-semibold leading-tight text-white">
                Atelier Catalogue
              </p>
              <p className="text-[11px] text-slate-400">Commerce admin</p>
            </div>
          </div>

          <div className="my-10 space-y-5">
            <h1 className="font-display text-2xl font-bold leading-snug tracking-tight text-white sm:text-3xl">
              Curate products with studio precision.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Manage inventory, enhance product photography, draft crisp copy, and publish localized descriptions from one editorial workspace.
            </p>
            <ul className="space-y-3 pt-2 text-xs text-slate-300">
              <li className="flex items-center gap-2.5">
                <Wand2 className="h-4 w-4 shrink-0 text-teal-400" aria-hidden="true" />
                <span>Gemini image enhancement with before/after slider</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 shrink-0 text-indigo-400" aria-hidden="true" />
                <span>Structured AI copywriting and tag suggestions</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Globe className="h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
                <span>Instant translation across EN, GU, HI, ES, and FR</span>
              </li>
            </ul>
          </div>

          <p className="text-xs text-slate-400">
            Session protected via HttpOnly cookies.
          </p>
        </div>

        {/* Right sign-in form */}
        <div className="flex flex-col justify-center p-8 sm:p-10 lg:col-span-7">
          <div className="mx-auto w-full max-w-sm space-y-6">
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-bold tracking-tight text-foreground">
                Sign in
              </h2>
              <p className="text-sm text-muted-foreground">
                Enter your workspace credentials to continue.
              </p>
            </div>

            {submitError ? <Alert variant="error">{submitError}</Alert> : null}

            <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@company.com"
                  aria-invalid={Boolean(errors.email)}
                  {...form.register("email")}
                />
                {errors.email ? (
                  <p className="text-xs text-destructive">{errors.email.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    className="pr-10"
                    aria-invalid={Boolean(errors.password)}
                    {...form.register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {errors.password ? (
                  <p className="text-xs text-destructive">{errors.password.message}</p>
                ) : null}
              </div>

              <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Sign in
              </Button>
            </form>

            {/* Local dev seed-account helper hint */}
            {process.env.NODE_ENV !== "production" ? (
              <div className="rounded-lg border border-border bg-muted/50 px-3.5 py-3 text-xs text-muted-foreground space-y-2">
                <p className="font-medium text-foreground">
                  Local dev seed accounts{" "}
                  <span className="font-normal text-muted-foreground">
                    (after <code className="rounded bg-card px-1 py-0.5 text-[11px]">npm run seed</code>)
                  </span>
                </p>
                <div className="grid gap-1.5 font-mono text-[11px] text-foreground">
                  <div className="flex flex-wrap items-center justify-between gap-1 rounded bg-card px-2 py-1 border border-border/70">
                    <span className="font-sans font-medium text-muted-foreground">Admin</span>
                    <span>admin@catalogue.local / Admin1234!</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 rounded bg-card px-2 py-1 border border-border/70">
                    <span className="font-sans font-medium text-muted-foreground">Editor</span>
                    <span>editor@catalogue.local / Editor1234!</span>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Defaults can be overridden via{" "}
                  <code className="rounded bg-card px-1 py-0.5 text-[11px]">backend/.env</code>.
                </p>
              </div>
            ) : null}

            <p className="text-center text-sm text-muted-foreground">
              Need an account?{" "}
              <Link
                href="/register"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Create account
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
