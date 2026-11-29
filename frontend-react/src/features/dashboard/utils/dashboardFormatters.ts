export function formatDueDate(isoDate: string): string {
  if (!isoDate) return "No due date";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function getDeadlineBadge(daysLeft: number): {
  label: string;
  tone: "neutral" | "emerald" | "blue" | "amber" | "red";
} {
  if (daysLeft < 0) {
    const overdueDays = Math.abs(daysLeft);
    return {
      label: overdueDays === 1 ? "1d overdue" : `${overdueDays}d overdue`,
      tone: "red",
    };
  }
  if (daysLeft === 0) return { label: "Due today", tone: "amber" };
  if (daysLeft === 1) return { label: "Tomorrow", tone: "amber" };
  if (daysLeft <= 3) return { label: `${daysLeft}d left`, tone: "blue" };
  return { label: `${daysLeft}d left`, tone: "emerald" };
}

