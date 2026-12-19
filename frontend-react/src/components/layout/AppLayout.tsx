import { Outlet } from "react-router-dom";
import { MobileBottomNav } from "./MobileBottomNav";
import { Navbar } from "./Navbar";

export function AppLayout() {
  return (
    <div className="min-h-screen w-full flex flex-col overflow-x-clip">
      <div className="af-shell min-h-screen w-full flex-1 flex flex-col gap-5 sm:gap-6 px-3.5 sm:px-6 lg:px-8 pt-3.5 pb-24 sm:py-5">
        <Navbar />
        <main className="flex-1 min-w-0 flex flex-col">
          <Outlet />
        </main>
      </div>
      <MobileBottomNav />
    </div>
  );
}
