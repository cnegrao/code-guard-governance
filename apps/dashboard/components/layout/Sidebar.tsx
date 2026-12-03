"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { Brand } from './Brand';
import { organisationDisplayName } from '@/lib/brand';

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: "◉" },
  { href: "/agents/canonical", label: "Agent Passports", icon: "◇" },
  { href: "/systems", label: "System Inventory", icon: "▣" },
  { href: "/discovery", label: "Repository Discovery", icon: "◎" },
  { href: "/graph", label: "Governed Graph", icon: "◈" },
  { href: "/governance", label: "Governance", icon: "◆" },
  { href: "/governance/reviews", label: "Review Queue", icon: "▤" },
  { href: "/search", label: "Search", icon: "◇" },
  { href: "/audit", label: "Audit Trail", icon: "◎" },
  { href: "/trust-assurance", label: "Trust & Assurance", icon: "◇" },
  { href: "/reports", label: "Reports", icon: "▤" },
  { href: "/agents", label: "Legacy inventory", icon: "◆" },
];

export function Sidebar() {
  const pathname = usePathname();
  const { session, logout } = useAuth();

  return (
    <aside className="w-64 border-r border-border-dark flex flex-col bg-surface-dark/50 h-screen sticky top-0">
      <div className="h-16 flex items-center gap-3 px-6 border-b border-border-dark shrink-0">
        <Brand />
      </div>

      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href || (item.href !== "/" && pathname?.startsWith(item.href + "/") && !NAV_ITEMS.some(other => other.href !== item.href && other.href.startsWith(item.href + "/") && pathname?.startsWith(other.href)));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                active
                  ? "bg-primary/10 text-primary font-medium"
                  : "text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <span className="text-xs w-4">{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-border-dark shrink-0">
        <div className="text-xs text-gray-500 truncate mb-2">
          {organisationDisplayName(session?.org?.name) ?? "..."}
        </div>
        <button
          onClick={logout}
          className="text-xs text-gray-400 hover:text-white transition-colors"
        >
          Sign Out
        </button>
      </div>
    </aside>
  );
}
