import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeyRound, ShieldCheck, UserCheck, UserPlus, UserX, X } from 'lucide-react';
import { sortModesByPriority } from '../context/AuthContext';
import { api } from '../lib/api';
import type { AllowedMode, User } from '../types';

const ALL_MODES: AllowedMode[] = ['Approved', 'Checked', 'Received'];

const ROLE_PRESETS: { label: string; modes: AllowedMode[]; isAdmin: boolean }[] = [
  { label: 'Super Admin', modes: [], isAdmin: true },
  { label: 'Approved User', modes: ['Approved', 'Checked', 'Received'], isAdmin: false },
  { label: 'Checked User', modes: ['Checked', 'Received'], isAdmin: false },
  { label: 'Received User', modes: ['Received'], isAdmin: false },
  { label: 'Custom', modes: ['Received'], isAdmin: false },
];

export const UserManagementTab: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Create User form state
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleType, setRoleType] = useState('Received User');
  const [selectedModes, setSelectedModes] = useState<AllowedMode[]>(['Received']);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [isDwStaff, setIsDwStaff] = useState(false);
  const [creating, setCreating] = useState(false);

  // Edit Permissions modal
  const editDialogRef = useRef<HTMLDialogElement | null>(null);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editRoleType, setEditRoleType] = useState('');
  const [editModes, setEditModes] = useState<AllowedMode[]>([]);
  const [editSuperAdmin, setEditSuperAdmin] = useState(false);
  const [editDwStaff, setEditDwStaff] = useState(false);

  // Reset Password modal
  const resetDialogRef = useRef<HTMLDialogElement | null>(null);
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listUsers();
      setUsers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handlePresetChange = (presetLabel: string) => {
    setRoleType(presetLabel);
    const preset = ROLE_PRESETS.find((p) => p.label === presetLabel);
    if (preset) {
      setSelectedModes(preset.modes);
      setIsSuperAdmin(preset.isAdmin);
    }
  };

  const toggleCreateMode = (mode: AllowedMode) => {
    setRoleType('Custom');
    setSelectedModes((prev) =>
      prev.includes(mode) ? prev.filter((m) => m !== mode) : [...prev, mode]
    );
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setToast('');
    setCreating(true);
    try {
      const created = await api.createUser({
        full_name: fullName.trim(),
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase() || undefined,
        password,
        role_type: roleType,
        allowed_modes: selectedModes,
        is_super_admin: isSuperAdmin,
        is_dw_staff: isDwStaff,
        is_active: true,
      });
      setToast(`Created user account "${created.username}" (${created.role_type}).`);
      setFullName('');
      setUsername('');
      setEmail('');
      setPassword('');
      setIsDwStaff(false);
      handlePresetChange('Received User');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (u: User) => {
    setEditingUser(u);
    setEditRoleType(u.role_type);
    setEditModes([...u.allowed_modes]);
    setEditSuperAdmin(u.is_super_admin);
    setEditDwStaff(Boolean(u.is_dw_staff));
    editDialogRef.current?.showModal();
  };

  const saveEditPermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setError('');
    setToast('');
    try {
      const updated = await api.updateUser(editingUser.id, {
        role_type: editRoleType,
        allowed_modes: editModes,
        is_super_admin: editSuperAdmin,
        is_dw_staff: editDwStaff,
      });
      editDialogRef.current?.close();
      setEditingUser(null);
      setToast(`Updated role permissions for ${updated.username}.`);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update permissions.');
    }
  };

  const handleToggleActive = async (u: User) => {
    setError('');
    setToast('');
    try {
      const updated = await api.updateUser(u.id, { is_active: !u.is_active });
      setToast(
        `${updated.username} is now ${updated.is_active ? 'Active' : 'Deactivated'}.`
      );
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user status.');
    }
  };

  const openResetModal = (u: User) => {
    setResetUser(u);
    setNewPassword('');
    resetDialogRef.current?.showModal();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setError('');
    setToast('');
    try {
      const res = await api.resetUserPassword(resetUser.id, newPassword);
      resetDialogRef.current?.close();
      setResetUser(null);
      setToast(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset password.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">User &amp; Role Management</h1>
        <p className="text-sm text-[#64748B]">
          Create accounts, assign hierarchical Received/Checked/Approved modes, toggle active status,
          and reset passwords.
        </p>
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {toast}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Create New User Card */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[#0F172A]">Create New User Account</h2>
        </div>

        <form onSubmit={handleCreateUser} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label htmlFor="new-name" className="block text-xs font-medium text-[#0F172A] mb-1">
                Full Name <span className="text-red-600">*</span>
              </label>
              <input
                id="new-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full Name"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-base md:text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-username" className="block text-xs font-medium text-[#0F172A] mb-1">
                Username <span className="text-red-600">*</span>
              </label>
              <input
                id="new-username"
                type="text"
                required
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="username"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-base md:text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-email" className="block text-xs font-medium text-[#0F172A] mb-1">
                Email <span className="text-[#64748B] font-normal">(optional)</span>
              </label>
              <input
                id="new-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email address (optional)"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-base md:text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-pwd" className="block text-xs font-medium text-[#0F172A] mb-1">
                Initial Password <span className="text-red-600">*</span>
              </label>
              <input
                id="new-pwd"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-base md:text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center pt-2 border-t border-[#E2E8F0]">
            <div className="lg:col-span-4">
              <label htmlFor="role-preset" className="block text-xs font-medium text-[#0F172A] mb-1">
                Role Preset
              </label>
              <select
                id="role-preset"
                value={roleType}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-base md:text-sm"
              >
                {ROLE_PRESETS.map((p) => (
                  <option key={p.label} value={p.label}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-5">
              <span className="block text-xs font-medium text-[#0F172A] mb-1.5">
                Permitted Modes &amp; Privileges
              </span>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                {ALL_MODES.map((m) => (
                  <label key={m} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedModes.includes(m)}
                      onChange={() => toggleCreateMode(m)}
                      className="accent-[#2563EB] w-4 h-4"
                    />
                    <span>{m}</span>
                  </label>
                ))}
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSuperAdmin}
                    onChange={(e) => setIsSuperAdmin(e.target.checked)}
                    className="accent-[#2563EB] w-4 h-4"
                  />
                  <span className="font-semibold text-[#2563EB]">Super Admin</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDwStaff}
                    onChange={(e) => setIsDwStaff(e.target.checked)}
                    className="accent-[#0D9488] w-4 h-4"
                  />
                  <span className="font-semibold text-[#0F766E]">Is DW Staff</span>
                </label>
              </div>
            </div>

            <div className="lg:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>{creating ? 'Creating...' : 'Create User'}</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Users Table */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC]">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Registered Accounts ({users.length})
          </h2>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-[#64748B]">Loading users...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold uppercase tracking-wider text-[#475569]">
                  <th scope="col" className="px-4 py-3">Name &amp; Username</th>
                  <th scope="col" className="px-4 py-3">Email</th>
                  <th scope="col" className="px-4 py-3">Role / Modes</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F8FAFC]/80">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#0F172A]">{u.full_name}</div>
                      <div className="text-xs text-[#64748B] font-mono">@{u.username}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#475569]">{u.email || '-'}</td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-semibold text-[#0F172A] mb-1">
                        {u.role_type}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {u.is_super_admin && (
                          <span className="rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB]">
                            Super Admin
                          </span>
                        )}
                        {u.is_dw_staff && (
                          <span className="rounded bg-teal-50 border border-teal-200 px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                            DW Staff
                          </span>
                        )}
                        {sortModesByPriority(u.allowed_modes).map((m) => (
                          <span
                            key={m}
                            className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-[#334155]"
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${u.is_active
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                          }`}
                      >
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-medium text-[#0F172A] cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                          <span>Roles</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openResetModal(u)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-medium text-[#0F172A] cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-[#475569]" aria-hidden="true" />
                          <span>Reset Pwd</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${u.is_active
                            ? 'border-red-200 bg-red-50 hover:bg-red-100 text-red-700'
                            : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                            }`}
                        >
                          {u.is_active ? (
                            <>
                              <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Deactivate</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Activate</span>
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Permissions Dialog */}
      <dialog
        ref={editDialogRef}
        aria-labelledby="edit-roles-title"
        className="w-[92vw] max-w-md rounded-xl border border-[#E2E8F0] bg-white p-0 shadow-xl"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC]">
          <h1 id="edit-roles-title" className="text-sm font-semibold text-[#0F172A]">
            Edit Permissions: {editingUser?.username}
          </h1>
          <button
            type="button"
            onClick={() => editDialogRef.current?.close()}
            aria-label="Close permissions dialog"
            className="rounded-lg p-1 text-[#64748B] hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={saveEditPermissions} className="p-5 space-y-4">
          <div>
            <label htmlFor="edit-role-type" className="block text-xs font-medium text-[#0F172A] mb-1">
              Role Label
            </label>
            <select
              id="edit-role-type"
              value={editRoleType}
              onChange={(e) => {
                const label = e.target.value;
                setEditRoleType(label);
                const preset = ROLE_PRESETS.find((p) => p.label === label);
                if (preset && label !== 'Custom') {
                  setEditModes(preset.modes);
                  setEditSuperAdmin(preset.isAdmin);
                }
              }}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-base md:text-sm"
            >
              {ROLE_PRESETS.map((p) => (
                <option key={p.label} value={p.label}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#0F172A]">Assigned Modes</span>
            <div className="flex flex-wrap gap-4 text-xs">
              {ALL_MODES.map((m) => (
                <label key={m} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editModes.includes(m)}
                    onChange={() => {
                      setEditRoleType('Custom');
                      setEditModes((prev) =>
                        prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
                      );
                    }}
                    className="accent-[#2563EB] w-4 h-4"
                  />
                  <span>{m}</span>
                </label>
              ))}
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editSuperAdmin}
                  onChange={(e) => setEditSuperAdmin(e.target.checked)}
                  className="accent-[#2563EB] w-4 h-4"
                />
                <span className="font-semibold text-[#2563EB]">Super Admin</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editDwStaff}
                  onChange={(e) => setEditDwStaff(e.target.checked)}
                  className="accent-[#0D9488] w-4 h-4"
                />
                <span className="font-semibold text-[#0F766E]">Is DW Staff</span>
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => editDialogRef.current?.close()}
              className="rounded-lg border border-[#E2E8F0] px-3.5 py-2 text-xs font-semibold text-[#475569] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Save Permissions
            </button>
          </div>
        </form>
      </dialog>

      {/* Reset Password Dialog */}
      <dialog
        ref={resetDialogRef}
        aria-labelledby="reset-pwd-title"
        className="w-[92vw] max-w-sm rounded-xl border border-[#E2E8F0] bg-white p-0 shadow-xl"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC]">
          <h1 id="reset-pwd-title" className="text-sm font-semibold text-[#0F172A]">
            Reset Password: {resetUser?.username}
          </h1>
          <button
            type="button"
            onClick={() => resetDialogRef.current?.close()}
            aria-label="Close password reset dialog"
            className="rounded-lg p-1 text-[#64748B] hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={handleResetPassword} className="p-5 space-y-4">
          <div>
            <label htmlFor="reset-pwd-input" className="block text-xs font-medium text-[#0F172A] mb-1">
              New Password <span className="text-red-600">*</span>
            </label>
            <input
              id="reset-pwd-input"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              autoFocus
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-base md:text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => resetDialogRef.current?.close()}
              className="rounded-lg border border-[#E2E8F0] px-3.5 py-2 text-xs font-semibold text-[#475569] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Update Password
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
};
