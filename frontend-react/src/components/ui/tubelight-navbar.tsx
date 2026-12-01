import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils/cn";

export interface TubelightNavItem {
  name: string;
  url: string;
  icon: LucideIcon;
}

interface NavBarProps {
  items: TubelightNavItem[];
  className?: string;
}

export function NavBar({ items, className }: NavBarProps) {
  const location = useLocation();
  const [activeTab, setActiveTab] = useState(items[0]?.name ?? "");

  useEffect(() => {
    const matched = items.find(
      (item) => item.url !== "#" && location.pathname.startsWith(item.url)
    );
    if (matched) {
      setActiveTab(matched.name);
    }
  }, [items, location.pathname]);

  if (items.length === 0) return null;

  return (
    <div
      className={cn(
        "fixed bottom-0 sm:top-0 sm:bottom-auto left-1/2 -translate-x-1/2 z-50 mb-6 sm:mb-0 sm:pt-6",
        className
      )}
    >
      <div className="flex items-center gap-2 sm:gap-3 bg-white/85 border border-[#E5ECFA] backdrop-blur-lg py-1 px-1 rounded-full shadow-lg">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.name;

          return (
            <Link
              key={item.name}
              to={item.url}
              onClick={() => setActiveTab(item.name)}
              className={cn(
                "relative cursor-pointer text-sm font-semibold px-4 sm:px-6 py-2 rounded-full transition-colors",
                "text-[#111B3A]/80 hover:text-[#3478F6]",
                isActive && "bg-[#EEF4FF] text-[#3478F6]"
              )}
            >
              <span className="hidden md:inline">{item.name}</span>
              <span className="md:hidden">
                <Icon size={18} strokeWidth={2.5} />
              </span>
              {isActive ? (
                <motion.div
                  layoutId="lamp"
                  className="absolute inset-0 w-full bg-[#3478F6]/5 rounded-full -z-10"
                  initial={false}
                  transition={{
                    type: "spring",
                    stiffness: 300,
                    damping: 30,
                  }}
                >
                  <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-8 h-1 bg-[#3478F6] rounded-t-full">
                    <div className="absolute w-12 h-6 bg-[#3478F6]/20 rounded-full blur-md -top-2 -left-2" />
                    <div className="absolute w-8 h-6 bg-[#3478F6]/20 rounded-full blur-md -top-1" />
                    <div className="absolute w-4 h-4 bg-[#3478F6]/20 rounded-full blur-sm top-0 left-2" />
                  </div>
                </motion.div>
              ) : null}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

