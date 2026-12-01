import { Outlet } from "react-router-dom";
import { MobileBottomNav } from "./MobileBottomNav";
import { Navbar } from "./Navbar";

export function AppLayout() {
  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-[#F5F4FB] md:bg-transparent">
      <div className="flex-1 min-w-0 flex flex-col">
        <main className="flex-1 px-3.5 sm:px-7 pt-3.5 pb-24 md:py-5 max-w-[1440px] w-full mx-auto space-y-4 sm:space-y-6">
          <Navbar />
          <Outlet />
        </main>
      </div>
      <MobileBottomNav />
    </div>
  );
}
