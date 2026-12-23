"use client";

import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Save,
  Shield,
  User as UserIcon,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authApi } from "@/lib/api";
import { notify } from "@/lib/notify";
import {
  changePasswordSchema,
  profileSchema,
  type ChangePasswordFormValues,
  type ProfileFormValues,
} from "@/lib/schemas";
import { formatDate, getInitials } from "@/lib/utils";

export default function ProfilePage() {
  const { user, setUser } = useAuth();

  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [profileSaving, setProfileSaving] = React.useState(false);

  const [passwordError, setPasswordError] = React.useState<string | null>(null);
  const [passwordSaving, setPasswordSaving] = React.useState(false);
  const [showCurrent, setShowCurrent] = React.useState(false);
  const [showNew, setShowNew] = React.useState(false);

  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: user?.name ?? "",
      email: user?.email ?? "",
    },
  });

  const passwordForm = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  React.useEffect(() => {
    if (user) {
      profileForm.reset({ name: user.name, email: user.email });
    }
  }, [user, profileForm]);

  const handleProfileSubmit = async (values: ProfileFormValues) => {
    setProfileError(null);
    setProfileSaving(true);
    try {
      const res = await authApi.updateProfile({
        name: values.name,
        email: values.email,
      });
      setUser(res.user);
      notify.success("Profile updated", {
        description: "Your account details have been saved.",
      });
    } catch (err: unknown) {
      const apiErr = err as { message?: string };
      setProfileError(apiErr?.message || "Could not update profile.");
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePasswordSubmit = async (values: ChangePasswordFormValues) => {
    setPasswordError(null);
    setPasswordSaving(true);
    try {
      await authApi.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      passwordForm.reset({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
      notify.success("Password changed", {
        description: "Use your new password the next time you sign in.",
      });
    } catch (err: unknown) {
      const apiErr = err as { message?: string };
      setPasswordError(apiErr?.message || "Could not change password.");
    } finally {
      setPasswordSaving(false);
    }
  };

  const pErrors = profileForm.formState.errors;
  const pwErrors = passwordForm.formState.errors;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Profile settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Update your display name, email address, and account password.
        </p>
      </div>

      {/* Account overview */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 font-display text-lg font-bold text-primary">
            {getInitials(user?.name)}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-display text-lg font-semibold text-foreground">
                {user?.name}
              </p>
              <Badge
                variant={user?.role === "admin" ? "indigo" : "secondary"}
                className="capitalize"
              >
                {user?.role === "admin" ? (
                  <Shield className="h-3 w-3" aria-hidden="true" />
                ) : null}
                {user?.role}
              </Badge>
            </div>
            <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
            <p className="text-xs text-muted-foreground">
              Member since {formatDate(user?.createdAt)}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Update Profile Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Personal information
          </CardTitle>
          <CardDescription>
            Changes are reflected immediately across the workspace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {profileError ? (
            <Alert variant="error" className="mb-4">
              {profileError}
            </Alert>
          ) : null}

          <form
            onSubmit={profileForm.handleSubmit(handleProfileSubmit)}
            noValidate
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="profile-name">Full name</Label>
                <Input
                  id="profile-name"
                  autoComplete="name"
                  aria-invalid={Boolean(pErrors.name)}
                  {...profileForm.register("name")}
                />
                {pErrors.name ? (
                  <p className="text-xs text-destructive">{pErrors.name.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="profile-email">Email</Label>
                <Input
                  id="profile-email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(pErrors.email)}
                  {...profileForm.register("email")}
                />
                {pErrors.email ? (
                  <p className="text-xs text-destructive">{pErrors.email.message}</p>
                ) : null}
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={profileSaving}>
                {profileSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                Save profile
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Change Password Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Change password
          </CardTitle>
          <CardDescription>
            Choose a strong password with at least 8 characters.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {passwordError ? (
            <Alert variant="error" className="mb-4">
              {passwordError}
            </Alert>
          ) : null}

          <form
            onSubmit={passwordForm.handleSubmit(handlePasswordSubmit)}
            noValidate
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="current-password">Current password</Label>
              <div className="relative">
                <Input
                  id="current-password"
                  type={showCurrent ? "text" : "password"}
                  autoComplete="current-password"
                  className="pr-10"
                  aria-invalid={Boolean(pwErrors.currentPassword)}
                  {...passwordForm.register("currentPassword")}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  aria-label={showCurrent ? "Hide current password" : "Show current password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showCurrent ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {pwErrors.currentPassword ? (
                <p className="text-xs text-destructive">
                  {pwErrors.currentPassword.message}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="new-password">New password</Label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={showNew ? "text" : "password"}
                    autoComplete="new-password"
                    className="pr-10"
                    aria-invalid={Boolean(pwErrors.newPassword)}
                    {...passwordForm.register("newPassword")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((prev) => !prev)}
                    aria-label={showNew ? "Hide new password" : "Show new password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showNew ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {pwErrors.newPassword ? (
                  <p className="text-xs text-destructive">
                    {pwErrors.newPassword.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-password">Confirm new password</Label>
                <Input
                  id="confirm-password"
                  type={showNew ? "text" : "password"}
                  autoComplete="new-password"
                  aria-invalid={Boolean(pwErrors.confirmPassword)}
                  {...passwordForm.register("confirmPassword")}
                />
                {pwErrors.confirmPassword ? (
                  <p className="text-xs text-destructive">
                    {pwErrors.confirmPassword.message}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={passwordSaving}>
                {passwordSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                )}
                Update password
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
