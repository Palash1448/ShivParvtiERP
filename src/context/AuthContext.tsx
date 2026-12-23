'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '@/lib/firebase';
import {
  ensureSuperAdminBootstrap,
  isSuperAdminSetupCompleted,
  markSuperAdminSetupCompleted,
} from '@/lib/firestore-service';
import { toAuthEmail, type PermissionKey, type UserProfile } from '@/types/erp';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isConfigured: boolean;
  isSuperAdmin: boolean;
  authError: string | null;
  hasPermission: (perm: PermissionKey) => boolean;
  signIn: (email: string, password: string) => Promise<void>;
  registerOwner: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);
  const pendingNameRef = useRef<string>('');
  const pendingAuthNoticeRef = useRef<string | null>(null);
  const isRegisteringOwnerRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth || !db) {
      return;
    }

    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setFirebaseUser(user);
      if (pendingAuthNoticeRef.current) {
        setAuthError(pendingAuthNoticeRef.current);
        pendingAuthNoticeRef.current = null;
      } else {
        setAuthError(null);
      }

      if (!user) {
        setProfile(null);
        setLoading(false);
        return;
      }

      try {
        // Verify the cached refresh token is still valid (e.g. after password update or user removal)
        await user.getIdToken();
      } catch (tokenErr) {
        const msg = tokenErr instanceof Error ? tokenErr.message : '';
        const notice = msg.includes('user-disabled')
          ? 'Your account has been deactivated. Contact the administrator.'
          : 'Your session expired or password was updated. Please sign in again.';
        pendingAuthNoticeRef.current = notice;
        await firebaseSignOut(auth!).catch(() => {});
        setFirebaseUser(null);
        setProfile(null);
        setAuthError(notice);
        setLoading(false);
        return;
      }

      const userRef = doc(db!, 'users', user.uid);
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists() && !isRegisteringOwnerRef.current) {
          if (await isSuperAdminSetupCompleted()) {
            const notice = 'Account profile not found. Ask your Super Admin to set up your login.';
            pendingAuthNoticeRef.current = notice;
            await firebaseSignOut(auth!).catch(() => {});
            setFirebaseUser(null);
            setProfile(null);
            setAuthError(notice);
            setLoading(false);
            return;
          }
          const created = await ensureSuperAdminBootstrap(
            user.uid,
            user.email || '',
            pendingNameRef.current || user.displayName || 'Super Admin'
          );
          pendingNameRef.current = '';
          setProfile(created);
        }

        unsubProfile = onSnapshot(
          userRef,
          (docSnap) => {
            if (docSnap.exists()) {
              const data = docSnap.data() as UserProfile;
              if (!data.active) {
                setAuthError('Your account has been deactivated. Contact the administrator.');
                setProfile(null);
              } else {
                if (data.role === 'super_admin') {
                  void markSuperAdminSetupCompleted(data.uid);
                }
                setProfile((prev) =>
                  prev &&
                  prev.uid === data.uid &&
                  prev.role === data.role &&
                  prev.branchId === data.branchId &&
                  prev.name === data.name &&
                  prev.active === data.active
                    ? prev
                    : data
                );
              }
            }
            setLoading(false);
          },
          (err) => {
            const msg = err.message.includes('permission')
              ? 'Firestore permissions denied. Deploy firestore.rules to project "shiv-parvati" (firebase deploy --only firestore).'
              : err.message;
            setAuthError(msg);
            setLoading(false);
          }
        );
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Failed to load user profile';
        const msg = raw.includes('permission')
          ? 'Firestore permissions denied. Deploy firestore.rules to project "shiv-parvati" (firebase deploy --only firestore).'
          : raw;
        setAuthError(msg);
        setLoading(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    if (!auth) throw new Error('Firebase Auth is not configured.');
    setAuthError(null);
    await signInWithEmailAndPassword(auth, toAuthEmail(email), password);
  };

  const registerOwner = async (name: string, email: string, password: string) => {
    if (!auth) throw new Error('Firebase Auth is not configured.');
    setAuthError(null);
    if (await isSuperAdminSetupCompleted()) {
      throw new Error(
        'One-time Super Admin setup is disabled because a Super Admin already exists. Please sign in.'
      );
    }
    pendingNameRef.current = name.trim();
    isRegisteringOwnerRef.current = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const created = await ensureSuperAdminBootstrap(
        cred.user.uid,
        email.trim(),
        name.trim()
      );
      setProfile(created);
    } finally {
      isRegisteringOwnerRef.current = false;
      pendingNameRef.current = '';
    }
  };

  const signOut = async () => {
    if (!auth) return;
    await firebaseSignOut(auth);
  };

  const isSuperAdmin = profile?.role === 'super_admin';

  const hasPermission = (perm: PermissionKey) => {
    if (!profile) return false;
    if (profile.role === 'super_admin') return true;
    return profile.permissions?.includes(perm) ?? false;
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        isConfigured: isFirebaseConfigured,
        isSuperAdmin,
        authError,
        hasPermission,
        signIn,
        registerOwner,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
