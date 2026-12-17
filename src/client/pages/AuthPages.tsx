import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { defaultBrand, type PublicBrand } from "../../domain/brand";
import { useAuth } from "../auth";
import { FullPage, Notice } from "../components/Shell";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { brandStyle, useDocumentBrand } from "../lib/brand";
import { ApiError, api } from "../lib/api";
import type { Agent, VaSession } from "../types";

export function LoginPage({ brand = defaultBrand() }: { brand?: PublicBrand }) {
  const { agent, va, config, loading, setAgent, setVa } = useAuth();
  useDocumentBrand(brand);
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  if (!loading && va) return <Navigate to={"/va"} replace />;
  if (!loading && agent) return <Navigate to={"/"} replace />;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    setNeedsVerification(false);
    try {
      const result = await api<{ agent?: Agent; va?: VaSession; role?: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      if (result.va) {
        setVa(result.va);
        navigate("/va");
        return;
      }
      if (!result.agent) throw new ApiError("Sign-in failed.", 500);
      setAgent(result.agent);
      navigate("/");
    } catch (caught) {
      setNeedsVerification(caught instanceof ApiError && caught.code === "email_unverified");
      setError(caught instanceof ApiError ? caught.message : "Sign-in failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthFrame
      brand={brand}
      title="Sign in"
      footer={
        <>
          New here? <Link to="/signup">Create an account</Link>
        </>
      }
    >
      <form className="grid gap-4" onSubmit={submit}>
        {error ? <Notice>{error}</Notice> : null}
        <Field id="email" label="Email">
          <Input id="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </Field>
        <Field id="password" label="Password">
          <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Signing in..." : "Sign in"}
        </Button>
        {needsVerification ? <ResendVerification email={email} /> : null}
      </form>
      {config?.seedEnabled ? (
        <div className="mt-6 rounded-xl border border-line bg-paper p-4 text-sm text-muted">
          <p className="font-medium text-ink">Fictional demo accounts</p>
          <p className="mt-2">Demo agent with a full book: casey.mora@northwind.example</p>
          <p>Newer agent: jordan.pike@northwind.example</p>
          <p className="mt-2">Password for both: DemoPass123!</p>
        </div>
      ) : null}
    </AuthFrame>
  );
}

export function SignupPage() {
  const { agent, loading, setAgent } = useAuth();
  useDocumentBrand(defaultBrand());
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", phone: "", agencyName: "" });
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [pendingEmail, setPendingEmail] = useState("");
  const [emailSent, setEmailSent] = useState(true);
  if (!loading && agent) return <Navigate to={"/"} replace />;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const result = await api<{ agent?: Agent; verificationRequired?: boolean; email?: string; emailSent?: boolean }>("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify(form),
      });
      if (result.verificationRequired) {
        setPendingEmail(result.email || form.email);
        setEmailSent(result.emailSent !== false);
        return;
      }
      if (!result.agent) throw new ApiError("Could not create the account.", 500);
      setAgent(result.agent);
      navigate("/");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not create the account.");
    } finally {
      setPending(false);
    }
  }

  if (pendingEmail) {
    return (
      <AuthFrame
        brand={defaultBrand()}
        title="Check your email"
        footer={
          <>
            Already verified? <Link to="/login">Sign in</Link>
          </>
        }
      >
        <div className="grid gap-4">
          <p>Check your email to verify your account.</p>
          <p className="text-sm text-muted">
            {emailSent
              ? `We sent a verification link to ${pendingEmail}. Open it to finish creating your Palace Desk account. The link expires in 24 hours.`
              : `Your account was created, but the verification email to ${pendingEmail} could not be sent. Resend it below.`}
          </p>
          <ResendVerification email={pendingEmail} />
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      brand={defaultBrand()}
      title="Create your account"
      footer={
        <>
          Already have an account? <Link to="/login">Sign in</Link>
        </>
      }
    >
      <form className="grid gap-4" onSubmit={submit}>
        {error ? <Notice>{error}</Notice> : null}
        <Field id="name" label="Your name">
          <Input id="name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
        </Field>
        <Field id="agency" label="Agency">
          <Input id="agency" value={form.agencyName} onChange={(event) => setForm({ ...form, agencyName: event.target.value })} />
        </Field>
        <Field id="phone" label="Callback number">
          <Input id="phone" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
        </Field>
        <p className="-mt-2 text-xs text-muted">This number is the one clients see in follow-up texts.</p>
        <Field id="email" label="Email">
          <Input id="email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
        </Field>
        <Field id="password" label="Password">
          <Input id="password" type="password" minLength={10} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required />
        </Field>
        <p className="-mt-2 text-xs text-muted">
          Use at least 10 characters.
        </p>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating..." : "Create account"}
        </Button>
      </form>
    </AuthFrame>
  );
}

const verifyRequests = new Map<string, Promise<{ agent: Agent }>>();

function verifyEmailRequest(token: string): Promise<{ agent: Agent }> {
  const existing = verifyRequests.get(token);
  if (existing) return existing;
  const pending = api<{ agent: Agent }>("/api/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
  verifyRequests.set(token, pending);
  return pending;
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token")?.trim() ?? "";
  const { setAgent } = useAuth();
  useDocumentBrand(defaultBrand());
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(Boolean(token));

  useEffect(() => {
    if (!token) {
      setError("This verification link is missing a token. Request a new email below.");
      setPending(false);
      return;
    }
    let cancelled = false;
    verifyEmailRequest(token)
      .then((result) => {
        if (cancelled) return;
        setAgent(result.agent);
        navigate("/");
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setPending(false);
        verifyRequests.delete(token);
        setError(caught instanceof ApiError ? caught.message : "Could not verify that email.");
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, setAgent, token]);

  return (
    <AuthFrame
      brand={defaultBrand()}
      title={pending ? "Verifying your email" : "Verify your email"}
      footer={
        <>
          <Link to="/login">Back to sign in</Link>
        </>
      }
    >
      {pending ? <p className="text-sm text-muted">Checking your verification link...</p> : null}
      {error ? (
        <div className="grid gap-4">
          <Notice>{error}</Notice>
          <p className="text-sm text-muted">Request a new link. It expires in 24 hours.</p>
          <ResendVerification />
        </div>
      ) : null}
    </AuthFrame>
  );
}

export function TeamSignInPage() {
  const { slug = "" } = useParams();
  const [brand, setBrand] = useState<PublicBrand | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    api<{ brand: PublicBrand }>(`/api/brand/${encodeURIComponent(slug)}`)
      .then((result) => setBrand(result.brand))
      .catch(() => setMissing(true));
  }, [slug]);
  if (missing) return <FullPage label="That team sign-in was not found." />;
  if (!brand) return <FullPage label="Opening..." />;
  return <LoginPage brand={brand} />;
}

function AuthFrame({
  brand,
  title,
  children,
  footer,
}: {
  brand: PublicBrand;
  title: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2" style={brandStyle(brand)}>
      <section className="px-6 py-10 text-[#f5f5f5] lg:px-12 lg:py-16" style={{ background: brand.primaryColor }}>
        <div className="flex items-center gap-3">
          {brand.logoUrl ? <img src={brand.logoUrl} alt="" className="h-12 w-12 rounded-full bg-paper object-cover" /> : null}
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#f5f5f5]/60">{brand.agencyLabel}</p>
            <p className="font-display text-3xl leading-none">{brand.appName}</p>
          </div>
        </div>
        <h1 className="mt-8 max-w-md font-display text-5xl leading-tight">Keep the policies you already wrote.</h1>
        <p className="mt-4 max-w-md text-[#f5f5f5]/75">
          A desk for each life insurance agent. See who is about to lapse, import carrier reports, and approve each follow-up text yourself.
        </p>
        {brand.supportEmail || brand.supportPhone ? (
          <p className="mt-6 text-sm text-[#f5f5f5]/70">{[brand.supportEmail, brand.supportPhone].filter(Boolean).join(" · ")}</p>
        ) : null}
        {brand.poweredBy ? <p className="mt-8 text-xs text-[#f5f5f5]/50">Powered by Retain</p> : null}
      </section>
      <section className="flex items-center px-6 py-10">
        <div className="mx-auto w-full max-w-md">
          <h2 className="font-display text-3xl">{title}</h2>
          <div className="mt-6">{children}</div>
          <p className="mt-6 text-sm text-muted [&_a]:font-medium [&_a]:text-teal-dark [&_a]:underline">{footer}</p>
        </div>
      </section>
    </div>
  );
}

function ResendVerification({ email }: { email?: string }) {
  const [value, setValue] = useState(email ?? "");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (email) setValue(email);
  }, [email]);

  async function send(event?: React.FormEvent) {
    event?.preventDefault();
    setPending(true);
    setNotice("");
    setError("");
    try {
      await api("/api/auth/resend-verification", { method: "POST", body: JSON.stringify({ email: value }) });
      setNotice("Verification email sent. It expires in 24 hours.");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not send the verification email.");
    } finally {
      setPending(false);
    }
  }

  if (email) {
    return (
      <div className="grid gap-3">
        {notice ? <Notice tone="ok">{notice}</Notice> : null}
        {error ? <Notice>{error}</Notice> : null}
        <Button type="button" variant="outline" disabled={pending} onClick={() => void send()}>
          {pending ? "Sending..." : "Resend verification email"}
        </Button>
      </div>
    );
  }

  return (
    <form className="grid gap-3" onSubmit={(event) => void send(event)}>
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      {error ? <Notice>{error}</Notice> : null}
      <Field id="resend-email" label="Email">
        <Input id="resend-email" type="email" autoComplete="email" value={value} onChange={(event) => setValue(event.target.value)} required />
      </Field>
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Sending..." : "Resend verification email"}
      </Button>
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
