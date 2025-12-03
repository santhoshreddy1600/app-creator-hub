import { Home, Sparkles, MessageCircle, User, PlusCircle } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { cn } from "@/lib/utils";

export const NavigationBar = () => {
  const navItems = [
    { to: "/", icon: Home, label: "Home" },
    { to: "/architect", icon: Sparkles, label: "AI Plans" },
    { to: "/add-property", icon: PlusCircle, label: "Sell" },
    { to: "/chats", icon: MessageCircle, label: "Chats" },
    { to: "/profile", icon: User, label: "Profile" },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-background border-t border-border z-50 safe-bottom">
      <div className="flex items-center justify-around h-16 max-w-lg mx-auto px-2">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className="flex flex-col items-center justify-center gap-1 px-3 py-2 rounded-lg transition-colors min-w-[60px]"
            activeClassName="text-primary"
          >
            <Icon className="h-5 w-5" />
            <span className="text-xs font-medium">{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
};
