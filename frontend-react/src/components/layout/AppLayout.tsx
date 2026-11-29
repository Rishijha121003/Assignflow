import { Outlet } from "react-router-dom";
import { Navbar } from "./Navbar";

export function AppLayout() {
  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex-1 min-w-0 flex flex-col">
        <main className="flex-1 px-4 sm:px-7 py-5 max-w-[1440px] w-full mx-auto space-y-6">
          <Navbar />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
