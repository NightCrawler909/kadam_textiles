import { demoRows } from "../services/demo";
import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import { supabase } from "../utils/supabase";
import { useRealtime } from "../hooks/useRealtime";
import { useUser } from "../hooks/useUser";
export default function NotificationBell() {
  const user = useUser(),
    [count, setCount] = useState(0);
  const refresh = useCallback(async () => {
    if (!user) return;
    if (user.id === "demo")
      return setCount(
        demoRows("notifications").length -
          demoRows("notification_reads").length,
      );
    const [{ count: total }, { count: read }] = await Promise.all([
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true }),
      supabase
        .from("notification_reads")
        .select("notification_id", { count: "exact", head: true })
        .eq("user_id", user.id),
    ]);
    setCount(Math.max(0, (total || 0) - (read || 0)));
  }, [user?.id]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useRealtime(["notifications", "notification_reads"], refresh);
  return (
    <Link
      to="/notifications"
      className="notification-bell"
      aria-label={`Notifications, ${count} unread`}
    >
      <Bell size={20} />
      {count > 0 && <span>{count > 99 ? "99+" : count}</span>}
    </Link>
  );
}
