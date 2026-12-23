import { Link } from "react-router";
import { useAuth } from "../auth";
import { moreGroups } from "./nav";
import { PageHead } from "./ui";

export function MorePage() {
  const { agent } = useAuth();
  const canManage = Boolean(agent?.managerPortal || agent?.teamRole === "manager" || agent?.platformOwner);
  const groups = moreGroups(canManage, Boolean(agent?.platformOwner));
  return (
    <div>
      <PageHead eyebrow="More" title="All tools" />
      <div className="space-y-5">
        {groups.map((group, groupIndex) => (
          <section key={group.title} className="v2-rise" style={{ animationDelay: `${groupIndex * 50}ms` }}>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-teal">{group.title}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {group.items.map((item) => (
                <Link key={item.to} to={item.to} className="v2-card v2-tap flex items-start gap-3 p-3">
                  <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
                  <span className="min-w-0"><span className="block text-sm font-medium text-ink">{item.label}</span>{item.hint ? <span className="block text-[11px] text-muted">{item.hint}</span> : null}</span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
