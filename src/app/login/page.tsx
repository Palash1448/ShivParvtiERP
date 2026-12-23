'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Database, Lock, Sparkles } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { isSuperAdminSetupCompleted, seedDemoDatabase } from '@/lib/firestore-service';
import { Button, Card, Input } from '@/components/ui';

function friendlyAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Authentication failed';
  if (
    raw.includes('auth/invalid-credential') ||
    raw.includes('auth/wrong-password') ||
    raw.includes('auth/user-not-found')
  ) {
    return 'Invalid Login ID / Email or password. If the account was deleted, recreate it via First-Time Owner Setup (for Super Admin) or Branches (for branch staff).';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'This email is already registered in Firebase Authentication. Sign in instead or use a new email.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'Too many failed sign-in attempts. Wait a few minutes and try again.';
  }
  if (raw.includes('auth/user-disabled')) {
    return 'This account has been disabled in Firebase Authentication.';
  }
  return raw;
}

export default function LoginPage() {
  const router = useRouter();
  const { profile, loading, isConfigured, authError, signIn, registerOwner } = useAuth();
  const [mode, setMode] = useState<'login' | 'setup'>('login');
  const [setupDisabled, setSetupDisabled] = useState<boolean>(false);
  const [setupChecked, setSetupChecked] = useState<boolean>(false);
  const [name, setName] = useState('Palash Borgave');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [seedAfterRegister, setSeedAfterRegister] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isConfigured) return;
    let active = true;
    isSuperAdminSetupCompleted().then((completed) => {
      if (!active) return;
      setSetupDisabled(completed);
      setSetupChecked(true);
      if (completed) setMode('login');
    });
    return () => {
      active = false;
    };
  }, [isConfigured]);

  useEffect(() => {
    if (!loading && profile) {
      router.replace('/services/give');
    }
  }, [loading, profile, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await signIn(email, password);
        router.replace('/services/give');
      } else {
        if (setupDisabled) {
          throw new Error('One-time admin setup is disabled after Super Admin creation.');
        }
        await registerOwner(name, email, password);
        setSetupDisabled(true);
        if (seedAfterRegister) {
          setStatusMsg('Creating Super Admin profile & seeding 3 branches of demo data...');
          const { auth } = await import('@/lib/firebase');
          if (auth?.currentUser) {
            await seedDemoDatabase(auth.currentUser.uid, email.trim());
          }
        }
        router.replace('/services/give');
      }
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Shiv Parvati Copiers & Printers"
            className="mx-auto h-16 w-16 object-contain"
          />
          <h1 className="text-2xl font-bold text-[#1E293B]">Shiv Parvati ERP</h1>
          <p className="text-sm text-[#64748B]">
            Multi-Branch Xerox, Printing & Corporate Gifting Management
          </p>
        </div>

        {!isConfigured && (
          <Card className="border-amber-200 bg-amber-50 p-4 space-y-2">
            <div className="flex items-start gap-2.5 text-amber-800">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1.5">
                <p className="font-semibold">Firebase Configuration Required</p>
                <p>
                  Add your Firebase Web App keys to <code className="font-mono bg-white px-1 rounded">.env.local</code>{' '}
                  (see <code className="font-mono bg-white px-1 rounded">.env.example</code>) and restart the server.
                </p>
                <pre className="rounded bg-white p-2 text-[11px] text-[#1E293B] overflow-x-auto border border-amber-200">
{`NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...`}
                </pre>
              </div>
            </div>
          </Card>
        )}

        <Card className="p-6 space-y-5">
          <div className="grid grid-cols-2 rounded-lg bg-[#F8FAFC] p-1 border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-[#2563EB] shadow-xs'
                  : 'text-[#64748B] hover:text-[#1E293B]'
              }`}
            >
              Staff / Owner Sign In
            </button>
            <button
              type="button"
              disabled={setupDisabled || !setupChecked}
              onClick={() => {
                if (setupDisabled) return;
                setMode('setup');
                setError(null);
              }}
              className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                setupDisabled || !setupChecked
                  ? 'text-[#94A3B8] cursor-not-allowed opacity-70'
                  : mode === 'setup'
                  ? 'bg-white text-[#2563EB] shadow-xs cursor-pointer'
                  : 'text-[#64748B] hover:text-[#1E293B] cursor-pointer'
              }`}
              title={
                setupDisabled
                  ? 'Disabled because Super Admin account is already created'
                  : 'Create the initial Super Admin account'
              }
            >
              {setupChecked && setupDisabled ? 'Setup Disabled (Admin Created)' : 'First-Time Owner Setup'}
            </button>
          </div>

          {(error || authError) && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-[#DC2626]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error || authError}</span>
            </div>
          )}

          {statusMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-xs text-[#16A34A]">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{statusMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'setup' && (
              <Input
                label="Owner Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Palash Borgave"
                required
              />
            )}

            <Input
              label={mode === 'login' ? 'Login ID / Email' : 'Owner Email Address'}
              type={mode === 'login' ? 'text' : 'email'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={
                mode === 'login' ? 'branch-id or user@shivparvatiprint.in' : 'owner@shivparvatiprint.in'
              }
              required
            />

            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              minLength={6}
              required
            />

            {mode === 'setup' && (
              <label className="flex items-start gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seedAfterRegister}
                  onChange={(e) => setSeedAfterRegister(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#E2E8F0] text-[#2563EB]"
                />
                <span className="text-xs text-[#475569]">
                  <strong className="text-[#1E293B] flex items-center gap-1">
                    <Database className="h-3.5 w-3.5 text-[#2563EB]" />
                    Populate Realistic Indian Demo Data
                  </strong>
                  Seeds 3 branches (Main Branch, Branch 2, Branch 3), 10 employees, 23 customers, 34 inventory items, 26 orders, invoices, expenses & alerts.
                </span>
              </label>
            )}

            <Button type="submit" className="w-full" size="lg" disabled={!isConfigured || submitting}>
              <Lock className="h-4 w-4" />
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In to Dashboard'
                : 'Create Super Admin & Launch'}
            </Button>
          </form>

          <div className="border-t border-[#E2E8F0] pt-4 text-xs text-[#64748B] space-y-1">
            <p className="font-medium text-[#1E293B] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
              Role-Based Branch Isolation
            </p>
            <p>
              Branch login IDs and passwords can only be set by the Super Admin from Branches or Employees.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
