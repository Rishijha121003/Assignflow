import { Badge } from "@/components/ui/StateFeedback";
import type { AcademicUnitResponse } from "../types/institution";

interface AcademicUnitSelectorProps {
  units: AcademicUnitResponse[];
  selectedUnitId: number | null;
  onChange: (unitId: number) => void;
  id?: string;
  label?: string;
}

export function AcademicUnitSelector({
  units,
  selectedUnitId,
  onChange,
  id = "admin-unit-select",
  label = "Academic Unit",
}: AcademicUnitSelectorProps) {
  const selected = units.find((u) => u.id === selectedUnitId) ?? null;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
      <label htmlFor={id} className="text-xs font-semibold text-[#181A33] shrink-0">
        {label}
      </label>
      <div className="flex items-center gap-2 min-w-0">
        <select
          id={id}
          value={selectedUnitId !== null ? String(selectedUnitId) : ""}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (!Number.isNaN(next) && next > 0) {
              onChange(next);
            }
          }}
          className="h-10 min-w-0 flex-1 sm:flex-initial sm:min-w-[220px] max-w-full rounded-full border border-[#E4E8F2] bg-white px-3.5 text-sm font-medium text-[#181A33] outline-none focus:border-[#5B52E5] focus:ring-2 focus:ring-[#5B52E5]/15"
        >
          {units.map((u) => (
            <option key={u.id} value={String(u.id)}>
              {u.name} ({u.unit_type === "school" ? "School" : "Department"}
              {u.code ? ` · ${u.code}` : ""})
            </option>
          ))}
        </select>
        {selected ? (
          <Badge
            tone={selected.unit_type === "school" ? "lavender" : "neutral"}
            className="capitalize shrink-0"
          >
            {selected.unit_type}
          </Badge>
        ) : null}
      </div>
    </div>
  );
}
