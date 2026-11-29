import { useQuery } from "@tanstack/react-query";
import { getSemesterReport } from "../services/reportsApi";

export function useSemesterReport(semesterId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["semester-report", semesterId],
    queryFn: () => getSemesterReport(semesterId!),
    enabled: enabled && semesterId !== null,
  });
}

