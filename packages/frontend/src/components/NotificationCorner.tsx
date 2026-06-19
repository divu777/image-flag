import { useJobStore } from "../store/jobStore";

const toneBorderVar: Record<string, string> = {
  info: "var(--color-info)",
  success: "var(--color-success)",
  error: "var(--color-danger)",
  warning: "var(--color-warning)",
};

export function NotificationCorner() {
  const { notifications, dismissNotification } = useJobStore();

  return (
    <div
      style={{
        position: "fixed",
        top: "var(--space-4)",
        right: "var(--space-4)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-2)",
        zIndex: 1000,
      }}
    >
      {notifications.map((n) => (
        <div
          key={n.id}
          onClick={() => dismissNotification(n.id)}
          className="card"
          style={{
            borderLeft: `4px solid ${toneBorderVar[n.tone]}`,
            boxShadow: "0 2px 8px rgba(15, 23, 42, 0.12)",
            padding: "var(--space-3) var(--space-4)",
            minWidth: 260,
            cursor: "pointer",
            fontSize: "var(--text-sm)",
          }}
        >
          {n.message}
        </div>
      ))}
    </div>
  );
}
