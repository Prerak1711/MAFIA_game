import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { auth, signInWithGoogle, signOutGoogle, waitForAuthReady } from '../firebase';
import { setActiveAuthUserId } from '../services/api';

interface FirebaseAuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  signIn: () => Promise<User | null>;
  logOut: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue>({
  user: null,
  authReady: false,
  signingIn: false,
  authError: null,
  signIn: async () => null,
  logOut: async () => {},
  clearAuthError: () => {},
});

export const useFirebaseAuth = () => useContext(FirebaseAuthContext);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (!active) return;
      setActiveAuthUserId(nextUser?.uid ?? null);
      setUser(nextUser);
      setAuthReady(true);
    });

    // Guarantee authReady flips even if persisted session finishes settling immediately
    void waitForAuthReady().then((restoredUser) => {
      if (!active) return;
      setActiveAuthUserId(restoredUser?.uid ?? null);
      setUser(restoredUser);
      setAuthReady(true);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signIn = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const signedInUser = await signInWithGoogle();
      return signedInUser;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Pop-up was blocked by your browser. Allow pop-ups for this site and try again.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
      }
      return null;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const logOut = useCallback(async () => {
    setAuthError(null);
    await signOutGoogle();
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <FirebaseAuthContext.Provider
      value={{ user, authReady, signingIn, authError, signIn, logOut, clearAuthError }}
    >
      {children}
    </FirebaseAuthContext.Provider>
  );
};

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = 'Something went wrong while syncing with the city archive.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error?.includes('Quota exceeded')) {
        friendly =
          'Daily cloud database quota has been reached. Quota resets at midnight Pacific Time.';
      } else if (parsed?.error) {
        friendly = parsed.error;
      }
    } catch {
      if (error.message) friendly = error.message;
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-[#0E0E11] text-[#F2F2F2] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#17171C] border border-[#282834] rounded-2xl p-6 space-y-4">
            <div className="w-11 h-11 rounded-xl bg-[#2A1217] border border-[#F85149]/50 flex items-center justify-center text-[#F85149]">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h1 className="font-display text-2xl font-bold">Connection Interrupted</h1>
            <p className="text-sm text-[#A0A0AB] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full h-11 rounded-xl bg-[#B3122B] hover:bg-[#C91834] text-sm font-semibold text-[#F2F2F2] flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Application
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
