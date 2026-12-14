import React, { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Save, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { SignaturePad } from './SignaturePad';

interface PasswordInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  autoComplete: 'current-password' | 'new-password';
  placeholder: string;
  minLength?: number;
  autoFocus?: boolean;
}

const PasswordInput: React.FC<PasswordInputProps> = ({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  minLength,
  autoFocus,
}) => {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-[#0F172A] mb-1">
        {label} <span className="text-red-600">*</span>
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 pr-10 text-base md:text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-pressed={visible}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute inset-y-0 right-0 flex items-center px-2.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
        >
          {visible ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
};

export const ProfileTab: React.FC = () => {
  const { user, setUserDirect } = useAuth();
  const [employeeName, setEmployeeName] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [designation, setDesignation] = useState('');
  const [budgetCode, setBudgetCode] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [bankNameBranch, setBankNameBranch] = useState('');
  const [signatureData, setSignatureData] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  const pwdDialogRef = useRef<HTMLDialogElement>(null);
  const pwdTitleId = useId();
  const oldPwdId = useId();
  const newPwdId = useId();
  const confirmPwdId = useId();
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPwd, setChangingPwd] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const [modalKey, setModalKey] = useState(0);

  useEffect(() => {
    if (!user) return;
    setEmployeeName(user.employee_name || user.full_name || '');
    setEmployeeId(user.employee_id || '');
    setDesignation(user.designation || '');
    setBudgetCode(user.budget_code || '');
    setAccountNo(user.account_no || '');
    setBankNameBranch(user.bank_name_branch || '');
    setSignatureData(user.signature_data || '');
  }, [user]);

  const openPasswordModal = () => {
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwdError('');
    setModalKey((k) => k + 1);
    pwdDialogRef.current?.showModal();
  };

  const closePasswordModal = () => {
    pwdDialogRef.current?.close();
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');

    if (newPassword.length < 6) {
      setPwdError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('New password and confirm password do not match.');
      return;
    }
    if (newPassword === oldPassword) {
      setPwdError('New password must be different from old password.');
      return;
    }

    setChangingPwd(true);
    try {
      const res = await api.changePassword({
        old_password: oldPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      closePasswordModal();
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
      setSavedMsg(res.message);
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setChangingPwd(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setError('');
    try {
      const updated = await api.updateProfile({
        employee_name: employeeName.trim(),
        employee_id: employeeId.trim(),
        designation: designation.trim(),
        budget_code: budgetCode.trim(),
        account_no: accountNo.trim(),
        bank_name_branch: bankNameBranch.trim(),
        signature_data: signatureData,
      });
      setUserDirect(updated);
      setSavedMsg('Profile and signature saved to database. Future bills and approvals will use these details.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
        <div className="px-6 py-5 border-b border-[#E2E8F0] bg-[#F8FAFC]/60">
          <h1 className="text-lg font-semibold text-[#0F172A]">Employee Profile &amp; Signature</h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            These details auto-populate your Conveyance Bill PDF.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {savedMsg && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{savedMsg}</span>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                Employee Name <span className="text-red-600">*</span>
              </label>
              <input
                id="prof-name"
                name="employee_name"
                type="text"
                autoComplete="name"
                required
                value={employeeName}
                onChange={(e) => setEmployeeName(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-base md:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prof-id" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                Employee ID
              </label>
              <input
                id="prof-id"
                name="employee_id"
                type="text"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                placeholder="N00000"
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-base md:text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prof-desig" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                Designation
              </label>
              <input
                id="prof-desig"
                name="designation"
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="Designation"
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-base md:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prof-budget" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                Budget Code
              </label>
              <input
                id="prof-budget"
                name="budget_code"
                type="text"
                value={budgetCode}
                onChange={(e) => setBudgetCode(e.target.value)}
                placeholder="000000000000"
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-base md:text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prof-ac" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                A/C No
              </label>
              <input
                id="prof-ac"
                name="account_no"
                type="text"
                value={accountNo}
                onChange={(e) => setAccountNo(e.target.value)}
                placeholder="Bank account number"
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-base md:text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prof-bank" className="block text-sm font-medium text-[#0F172A] mb-1.5">
                Bank Name &amp; Branch
              </label>
              <input
                id="prof-bank"
                name="bank_name_branch"
                type="text"
                value={bankNameBranch}
                onChange={(e) => setBankNameBranch(e.target.value)}
                placeholder="Standard Chartered Bank, Gulshan Branch"
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-base md:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[#E2E8F0]">
            <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Digital Signature</h2>
            <SignaturePad value={signatureData} onChange={setSignatureData} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={openPasswordModal}
              className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4 text-[#475569]" aria-hidden="true" />
              <span>Change Password</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Saving Profile...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Change Password Popup Dialog */}
      <dialog
        ref={pwdDialogRef}
        aria-labelledby={pwdTitleId}
        onClick={(e) => {
          if (e.target === pwdDialogRef.current) {
            closePasswordModal();
          }
        }}
        className="w-[92vw] max-w-md rounded-xl border border-[#E2E8F0] bg-white p-0 shadow-xl"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC]">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
            <h2 id={pwdTitleId} className="text-sm font-semibold text-[#0F172A]">
              Change Password
            </h2>
          </div>
          <button
            type="button"
            onClick={closePasswordModal}
            aria-label="Close change password dialog"
            className="rounded-lg p-1 text-[#64748B] hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form key={modalKey} onSubmit={handlePasswordChange} className="p-5 space-y-4">
          {pwdError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              {pwdError}
            </div>
          )}

          <PasswordInput
            id={oldPwdId}
            label="Old Password"
            value={oldPassword}
            onChange={setOldPassword}
            autoComplete="current-password"
            placeholder="Enter current password"
            autoFocus
          />

          <PasswordInput
            id={newPwdId}
            label="New Password"
            value={newPassword}
            onChange={setNewPassword}
            autoComplete="new-password"
            placeholder="Minimum 6 characters"
            minLength={6}
          />

          <PasswordInput
            id={confirmPwdId}
            label="Confirm Password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
            placeholder="Re-enter new password"
            minLength={6}
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={closePasswordModal}
              className="rounded-lg border border-[#E2E8F0] px-3.5 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={changingPwd}
              className="rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              {changingPwd ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
};
