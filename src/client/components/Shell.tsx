import { cn } from "../lib/cn";

export function FullPage({ label }: { label: string }) {
  return <div className="grid min-h-screen place-items-center text-sm text-muted">{label}</div>;
}

export function Notice({ children, tone = "error" }: { children: React.ReactNode; tone?: "error" | "ok" }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("rounded-lg border px-3 py-2 text-sm", tone === "error" ? "border-danger/30 bg-danger/5 text-danger" : "border-teal/30 bg-teal/5 text-teal-dark")}>
      {children}
    </div>
  );
}
