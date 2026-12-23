"use client";

import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { usersApi } from "@/lib/api";
import { notify } from "@/lib/notify";
import {
  userCreateSchema,
  userEditSchema,
  type UserCreateFormValues,
  type UserEditFormValues,
} from "@/lib/schemas";
import type { Pagination, User, UserRole } from "@/lib/types";
import { formatDate, formatNumber, getEntityId, getInitials } from "@/lib/utils";

const ALL_VALUE = "__all__";

function CreateUserDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => Promise<void>;
}) {
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const form = useForm<UserCreateFormValues>({
    resolver: zodResolver(userCreateSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      role: "user",
      isActive: true,
    },
  });

  const watchedRole = useWatch({ control: form.control, name: "role" }) ?? "user";
  const watchedIsActive = useWatch({ control: form.control, name: "isActive" }) ?? true;

  const onSubmit = async (values: UserCreateFormValues) => {
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await usersApi.create(values);
      notify.success("User created", {
        description: `${values.email} has been added.`,
      });
      onOpenChange(false);
      await onCreated();
    } catch (err: unknown) {
      const apiErr = err as { message?: string };
      setSubmitError(apiErr?.message || "Failed to create user.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const { errors } = form.formState;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add user</DialogTitle>
          <DialogDescription>
            Create a new team account with standard member or administrator privileges.
          </DialogDescription>
        </DialogHeader>

        {submitError ? <Alert variant="error">{submitError}</Alert> : null}

        <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="create-name">Full name</Label>
            <Input
              id="create-name"
              placeholder="Alex Rivera"
              aria-invalid={Boolean(errors.name)}
              {...form.register("name")}
            />
            {errors.name ? (
              <p className="text-xs text-destructive">{errors.name.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="create-email">Email</Label>
            <Input
              id="create-email"
              type="email"
              placeholder="alex@company.com"
              aria-invalid={Boolean(errors.email)}
              {...form.register("email")}
            />
            {errors.email ? (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="create-password">Temporary password</Label>
            <Input
              id="create-password"
              type="password"
              placeholder="At least 8 characters"
              aria-invalid={Boolean(errors.password)}
              {...form.register("password")}
            />
            {errors.password ? (
              <p className="text-xs text-destructive">{errors.password.message}</p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="create-role">Role</Label>
              <Select
                value={watchedRole}
                onValueChange={(v) =>
                  form.setValue("role", v as UserRole, { shouldValidate: true })
                }
              >
                <SelectTrigger id="create-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="user">User</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2 self-end h-10">
              <Label htmlFor="create-active" className="text-sm font-medium">
                Active
              </Label>
              <Switch
                id="create-active"
                checked={watchedIsActive}
                onCheckedChange={(checked) => form.setValue("isActive", checked)}
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Create user
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditUserDialog({
  user,
  isSelf,
  onOpenChange,
  onUpdated,
}: {
  user: User | null;
  isSelf: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: () => Promise<void>;
}) {
  const [submitError, setSubmitError] = React.useState<{
    severity: "error" | "warning";
    message: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const form = useForm<UserEditFormValues>({
    resolver: zodResolver(userEditSchema),
    defaultValues: {
      name: user?.name ?? "",
      email: user?.email ?? "",
      password: "",
      role: user?.role ?? "user",
      isActive: user?.isActive ?? true,
    },
  });

  const watchedRole = useWatch({ control: form.control, name: "role" }) ?? "user";
  const watchedIsActive = useWatch({ control: form.control, name: "isActive" }) ?? true;

  const onSubmit = async (values: UserEditFormValues) => {
    if (!user) return;
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await usersApi.update(getEntityId(user), {
        name: values.name,
        email: values.email,
        role: values.role,
        isActive: values.isActive,
        ...(values.password ? { password: values.password } : {}),
      });
      notify.success("User updated", {
        description: `Saved changes for ${values.email}.`,
      });
      onOpenChange(false);
      await onUpdated();
    } catch (err: unknown) {
      const apiErr = err as { message?: string; severity?: string };
      setSubmitError({
        severity: apiErr?.severity === "warning" ? "warning" : "error",
        message: apiErr?.message || "Could not update user.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const { errors } = form.formState;

  return (
    <Dialog open={Boolean(user)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit user</DialogTitle>
          <DialogDescription>
            Update account profile, role, status, or reset password.
          </DialogDescription>
        </DialogHeader>

        {isSelf ? (
          <Alert variant="warning">
            You are editing your own account. Self-demotion and self-deactivation are blocked by server policy.
          </Alert>
        ) : null}

        {submitError ? (
          <Alert variant={submitError.severity}>{submitError.message}</Alert>
        ) : null}

        <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-name">Full name</Label>
            <Input
              id="edit-name"
              aria-invalid={Boolean(errors.name)}
              {...form.register("name")}
            />
            {errors.name ? (
              <p className="text-xs text-destructive">{errors.name.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-email">Email</Label>
            <Input
              id="edit-email"
              type="email"
              aria-invalid={Boolean(errors.email)}
              {...form.register("email")}
            />
            {errors.email ? (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-password">New password (optional)</Label>
            <Input
              id="edit-password"
              type="password"
              placeholder="Leave blank to keep current password"
              aria-invalid={Boolean(errors.password)}
              {...form.register("password")}
            />
            {errors.password ? (
              <p className="text-xs text-destructive">{errors.password.message}</p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-role">Role</Label>
              <Select
                value={watchedRole}
                onValueChange={(v) =>
                  form.setValue("role", v as UserRole, { shouldValidate: true })
                }
              >
                <SelectTrigger id="edit-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="user">User</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2 self-end h-10">
              <Label htmlFor="edit-active" className="text-sm font-medium">
                Active
              </Label>
              <Switch
                id="edit-active"
                checked={watchedIsActive}
                onCheckedChange={(checked) => form.setValue("isActive", checked)}
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function UsersPage() {
  const { user: currentUser, isAdmin } = useAuth();
  const currentUserId = getEntityId(currentUser);

  const [users, setUsers] = React.useState<User[]>([]);
  const [pagination, setPagination] = React.useState<Pagination>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<UserRole | "">("");
  const [activeFilter, setActiveFilter] = React.useState<string>("");
  const [page, setPage] = React.useState(1);

  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editTarget, setEditTarget] = React.useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<User | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const [reloadTick, setReloadTick] = React.useState(0);

  const reloadUsers = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }, []);

  React.useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    usersApi
      .list(
        {
          search: debouncedSearch,
          role: roleFilter,
          isActive: activeFilter,
          page,
          limit: 10,
        },
        true
      )
      .then((res) => {
        if (!active) return;
        setUsers(res.items ?? []);
        setPagination(
          res.pagination ?? {
            page,
            limit: 10,
            total: res.items?.length ?? 0,
            totalPages: 1,
          }
        );
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const apiErr = err as { message?: string };
        const msg = apiErr?.message || "Failed to load users.";
        setError(msg);
        notify.fromApiError(err, msg);
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, debouncedSearch, roleFilter, activeFilter, page, reloadTick]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await usersApi.remove(getEntityId(deleteTarget));
      notify.success("User deleted", {
        description: `${deleteTarget.email} has been removed.`,
      });
      setDeleteTarget(null);
      await reloadUsers();
    } catch {
      // api.ts surfaces exact server guard error/warning toast
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
          User management
        </h1>
        <Alert variant="warning" title="Administrator access required">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Your account role does not have permission to view or manage workspace users.
            </span>
          </div>
        </Alert>
      </div>
    );
  }

  const hasFilters = Boolean(debouncedSearch || roleFilter || activeFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            User management
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage team accounts, roles, and active status. Server guards protect against self-lockout and removing the last admin.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add user
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name or email..."
              aria-label="Search users"
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={roleFilter || ALL_VALUE}
              onValueChange={(val) => {
                setRoleFilter(val === ALL_VALUE ? "" : (val as UserRole));
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[140px]" aria-label="Filter by role">
                <SelectValue placeholder="All roles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_VALUE}>All roles</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="user">User</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={activeFilter || ALL_VALUE}
              onValueChange={(val) => {
                setActiveFilter(val === ALL_VALUE ? "" : val);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[150px]" aria-label="Filter by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_VALUE}>All statuses</SelectItem>
                <SelectItem value="true">Active</SelectItem>
                <SelectItem value="false">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Alert variant="error" title="Could not load users">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void reloadUsers()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </div>
        </Alert>
      ) : null}

      {isLoading ? (
        <Card className="p-4 space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 py-2">
              <Skeleton className="h-9 w-9 rounded-full" />
              <Skeleton className="h-5 flex-1" />
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-8 w-20" />
            </div>
          ))}
        </Card>
      ) : !error && users.length === 0 ? (
        <EmptyState
          icon={Users}
          title={hasFilters ? "No matching users" : "No users found"}
          description={
            hasFilters
              ? "Try clearing your search or role filters."
              : "Add your first workspace member to get started."
          }
          action={
            hasFilters ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedSearch("");
                  setRoleFilter("");
                  setActiveFilter("");
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            ) : (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add user
              </Button>
            )
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {users.map((u) => {
                  const uid = getEntityId(u);
                  const isSelf = Boolean(currentUserId && uid === currentUserId);
                  return (
                    <tr key={uid} className="transition-colors hover:bg-muted/35">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                            {getInitials(u.name)}
                          </div>
                          <div className="min-w-0">
                            <p className="flex items-center gap-2 truncate font-medium text-foreground">
                              {u.name}
                              {isSelf ? (
                                <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                                  You
                                </Badge>
                              ) : null}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {u.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge
                          variant={u.role === "admin" ? "indigo" : "secondary"}
                          className="capitalize"
                        >
                          {u.role === "admin" ? (
                            <Shield className="h-3 w-3" aria-hidden="true" />
                          ) : null}
                          {u.role}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant={u.isActive ? "success" : "destructive"}>
                          {u.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                        {formatDate(u.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setEditTarget(u)}
                            aria-label={`Edit ${u.name}`}
                          >
                            <Edit3 className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setDeleteTarget(u)}
                            aria-label={`Delete ${u.name}`}
                            className="text-muted-foreground hover:bg-red-50 hover:text-destructive dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {!isLoading && !error && pagination.totalPages > 1 ? (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-xs text-muted-foreground tabular-nums">
            Page <span className="font-medium text-foreground">{pagination.page}</span> of{" "}
            <span className="font-medium text-foreground">{pagination.totalPages}</span> (
            {formatNumber(pagination.total)} users)
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      <CreateUserDialog
        key={createOpen ? "create-open" : "create-closed"}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={reloadUsers}
      />

      <EditUserDialog
        key={editTarget ? getEntityId(editTarget) : "edit-none"}
        user={editTarget}
        isSelf={Boolean(editTarget && currentUserId && getEntityId(editTarget) === currentUserId)}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
        onUpdated={reloadUsers}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete user account?"
        description={
          deleteTarget && getEntityId(deleteTarget) === currentUserId
            ? "Deleting your own account is blocked by server policy, so this action will return a warning."
            : `This will permanently delete "${deleteTarget?.name ?? ""}" (${deleteTarget?.email ?? ""}).`
        }
        confirmLabel="Delete user"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
