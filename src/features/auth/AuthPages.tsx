import { lazy, Suspense, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { z } from 'zod';
import { useAuth } from '@/app/auth';
import { AuthArt } from './AuthArt';
import { LegalFooter } from '@/components/LegalFooter';
import { SegmentedControl } from '@/components/controls';
import { MoonIcon, SunIcon } from '@/components/ThemeToggle';
import { Alert, Button, PageTitle, Spinner, TextField } from '@/components/ui';
import { envResult } from '@/lib/env';
import { setTheme, useTheme } from '@/lib/theme';
import { requireSupabase } from '@/lib/supabase';

// One-click seed accounts: dev builds against a local Supabase only. Production builds drop the import.
const isLocalSupabase = envResult.ok && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(envResult.env.supabaseUrl);
const DevSignIn = import.meta.env.DEV && isLocalSupabase ? lazy(() => import('./DevSignIn')) : null;

// Icons as the labels (the screen-reader text names each one), the same sun and moon as the app's theme button.
const THEME_OPTIONS = [
  { value: 'light', label: <span className="flex [&_svg]:size-4"><SunIcon /><span className="sr-only">Light</span></span> },
  { value: 'dark', label: <span className="flex [&_svg]:size-4"><MoonIcon /><span className="sr-only">Dark</span></span> },
] as const;

function AuthFrame({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  const [theme] = useTheme();
  return (
    <div className="auth-backdrop flex min-h-dvh flex-col lg:grid lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1fr)]">
      {/* Phones and tablets: the band takes most of the screen the form leaves, between 8rem and 20% of its height, so the page fits one screen. */}
      <div className="relative min-h-32 max-h-[20dvh] flex-[3_1_8rem] lg:sticky lg:top-0 lg:h-dvh lg:max-h-none lg:flex-none lg:p-3 lg:pr-0">
        <AuthArt />
      </div>

      <main className="relative flex grow flex-col px-4 py-6 sm:px-10 lg:px-16 lg:py-10">
        <div className="flex items-center justify-between">
          <img src="/logo/mps-full-logo.png" alt="Modern Physique Systems" className="brand-logo h-7 w-auto lg:h-9" />
          <SegmentedControl label="Colour theme" options={THEME_OPTIONS} value={theme} onChange={setTheme} optionClassName="flex items-center justify-center" />
        </div>

        <div className="page-enter my-auto w-full max-w-sm py-6 lg:py-16">
          <PageTitle>{title}</PageTitle>
          {lead ? <p className="mt-2 text-base text-muted">{lead}</p> : null}
          <div className="mt-8">{children}</div>
        </div>

        <LegalFooter className="mt-6" />
      </main>
    </div>
  );
}

// Strips whitespace and zero-width characters that paste and autofill can add.
const emailText = z.string().transform((v) => v.replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, ''));

const SignInInput = z.object({ email: emailText.pipe(z.email('Enter your email address')), password: z.string().min(1, 'Enter your password') });

export function SignInPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (auth.status === 'signed_in') return <Navigate to="/" replace />;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = SignInInput.safeParse({ email: form.get('email'), password: form.get('password') });
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    await signIn(parsed.data);
  }

  async function signIn(credentials: { email: string; password: string }) {
    setBusy(true);
    setError(null);
    const { error: signInError } = await requireSupabase().auth.signInWithPassword(credentials);
    setBusy(false);
    // Same message for unknown email and wrong password.
    if (signInError) return setError(signInError.status === 400 ? 'Email or password is incorrect.' : 'Sign-in is unavailable right now. Try again shortly.');
    navigate('/', { replace: true });
  }

  return (
    <AuthFrame title="Sign in" lead="Your training, nutrition and progress with Modern Physique Systems.">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        <TextField label="Password" name="password" type="password" autoComplete="current-password" required />
        <Alert visible={!!error}>{error}</Alert>
        <Button type="submit" busy={busy}>
          Sign in
        </Button>
        <Link to="/forgot-password" className="inline-flex min-h-11 items-center justify-self-start text-sm text-muted hover:text-text">
          <span className="link">Forgot your password?</span>
        </Link>
        <p className="text-xs text-muted/60">Accounts are created by invitation from your coach.</p>
      </form>
      {DevSignIn ? (
        <Suspense fallback={null}>
          <DevSignIn onSignIn={signIn} />
        </Suspense>
      ) : null}
    </AuthFrame>
  );
}

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = emailText.pipe(z.email()).safeParse(new FormData(e.currentTarget).get('email'));
    if (!email.success) return setError('Enter your email address.');
    setBusy(true);
    setError(null);
    const { error: resetError } = await requireSupabase().auth.resetPasswordForEmail(email.data, {
      redirectTo: `${window.location.origin}/auth/callback`,
    });
    setBusy(false);
    if (resetError && resetError.status !== 400) return setError('We could not send the email right now. Try again shortly.');
    setSent(true);
  }

  return (
    <AuthFrame title="Reset your password" lead="We’ll email you a link to choose a new one.">
      {sent ? (
        <Alert tone="success">If that address has an account, a reset link is on its way.</Alert>
      ) : (
        <form onSubmit={submit} noValidate className="grid gap-4">
          <TextField label="Email" name="email" type="email" autoComplete="email" />
          <Alert visible={!!error}>{error}</Alert>
          <Button type="submit" busy={busy}>
            Send reset link
          </Button>
        </form>
      )}
      <Link to="/sign-in" className="mt-4 inline-flex min-h-11 items-center text-sm text-muted hover:text-text">
        <span className="link">Back to sign in</span>
      </Link>
    </AuthFrame>
  );
}

/** Landing page for invitation and recovery links: the session comes from the link; the user sets a password. */
export function AuthCallbackPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Read once: the Auth client clears the hash after it has used the link.
  const [link] = useState(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    return { error: hash.get('error_description'), type: hash.get('type') };
  });

  if (auth.status === 'loading') {
    return (
      <AuthFrame title="Checking your link">
        <Spinner label="One moment" />
      </AuthFrame>
    );
  }
  if (auth.status === 'signed_out') {
    return (
      <AuthFrame title="Link expired" lead="Enter your email and we will send a new link.">
        <NewLinkForm reason={link.error ?? 'This invitation or reset link is invalid or has expired.'} />
        <Link to="/sign-in" className="mt-4 inline-flex min-h-11 items-center text-sm text-muted hover:text-text">
          <span className="link">Back to sign in</span>
        </Link>
      </AuthFrame>
    );
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get('password') ?? '');
    if (password.length < 10) return setError('Use at least 10 characters.');
    if (password !== form.get('confirm')) return setError('The passwords do not match.');
    setBusy(true);
    const { error: updateError } = await requireSupabase().auth.updateUser({ password });
    setBusy(false);
    if (updateError) return setError(updateError.message);
    navigate('/', { replace: true });
  }

  return (
    <AuthFrame
      title={link.type === 'recovery' ? 'Reset your password' : 'Set your password'}
      lead={link.type === 'recovery' ? 'Choose a new password for your account.' : 'Choose a password to finish setting up your account.'}
    >
      <form onSubmit={submit} noValidate className="grid gap-4">
        <TextField label="New password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters." />
        <TextField label="Confirm password" name="confirm" type="password" autoComplete="new-password" />
        <Alert visible={!!error}>{error}</Alert>
        <Button type="submit" busy={busy}>
          Save password
        </Button>
      </form>
    </AuthFrame>
  );
}

/** Asks the server for a fresh link. The answer is the same whether or not the address has an account. */
function NewLinkForm({ reason }: { reason: string }) {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = emailText.pipe(z.email()).safeParse(new FormData(e.currentTarget).get('email'));
    if (!email.success) return setError('Enter your email address.');
    setBusy(true);
    setError(null);
    const { error: requestError } = await requireSupabase().functions.invoke('request-new-link', {
      body: { email: email.data, redirectTo: `${window.location.origin}/auth/callback` },
    });
    setBusy(false);
    if (requestError) return setError('We could not send the email right now. Try again shortly.');
    setSent(true);
  }

  if (sent) return <Alert tone="success">If that address has an account, a new link is on its way. Links work once and expire, so use the newest email.</Alert>;
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <Alert>{reason}</Alert>
      <TextField label="Email" name="email" type="email" autoComplete="email" />
      <Alert visible={!!error}>{error}</Alert>
      <Button type="submit" busy={busy}>Send a new link</Button>
    </form>
  );
}
