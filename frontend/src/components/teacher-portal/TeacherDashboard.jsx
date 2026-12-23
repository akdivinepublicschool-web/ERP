import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Loader2,
  User,
} from "lucide-react";
import api from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import TeacherShell from "./TeacherShell";
import TeacherNotificationModal from "./TeacherNotificationModal";
import ExtendedAbsenceModal from "./ExtendedAbsenceModal";
import {
  SCHOOL_TIMEZONE,
  formatSchoolDate,
  getSchoolDayNumber,
  getSchoolGreeting,
} from "./teacherPortalConfig";
import attendanceIcon from "../../assets/teacher-portal/Attendance.webp";
import homeworkIcon from "../../assets/teacher-portal/Homework.webp";
import classesIcon from "../../assets/teacher-portal/Classes.webp";
import noticesIcon from "../../assets/teacher-portal/Notices.webp";

const getIndiaDateKey = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: SCHOOL_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const formatPunchTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: SCHOOL_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
};

const TeacherDashboard = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [now, setNow] = useState(() => new Date());
  const [schoolDateKey, setSchoolDateKey] = useState(() => getIndiaDateKey());
  const [classTeacherOf, setClassTeacherOf] = useState([]);
  const [absenceData, setAbsenceData] = useState(null);
  const [absenceLoading, setAbsenceLoading] = useState(true);

  const [todayRecord, setTodayRecord] = useState(null);
  const [attendanceLoading, setAttendanceLoading] = useState(true);
  const [markingState, setMarkingState] = useState("idle"); // idle | locating | marking

  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [latestAnnouncement, setLatestAnnouncement] = useState(null);

  const [notifModalOpen, setNotifModalOpen] = useState(false);
  const [absenceModalOpen, setAbsenceModalOpen] = useState(false);

  // Midnight rollover watcher (Asia/Kolkata)
  useEffect(() => {
    const timer = setInterval(() => {
      const nextNow = new Date();
      setNow(nextNow);
      const nextKey = getIndiaDateKey(nextNow);
      setSchoolDateKey((prev) => (prev === nextKey ? prev : nextKey));
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const loadDashboard = useCallback(async (targetDateKey) => {
    setAbsenceLoading(true);
    setAttendanceLoading(true);

    const [statsRes, myAttRes, countRes, announceRes, noticeCountRes] = await Promise.allSettled([
      api.get("/teachers/dashboard/stats"),
      api.get("/attendance/staff/my-analysis"),
      api.get("/notifications/unread-count"),
      api.get("/announcements/latest"),
      api.get("/announcements/unread-count"),
    ]);

    if (statsRes.status === "fulfilled" && statsRes.value?.data?.success) {
      const payload = statsRes.value.data.data || {};
      setClassTeacherOf(Array.isArray(payload.classTeacherOf) ? payload.classTeacherOf : []);
      setAbsenceData(payload.extendedAbsenceAlerts || null);
    } else {
      setAbsenceData(null);
    }
    setAbsenceLoading(false);

    if (myAttRes.status === "fulfilled" && myAttRes.value?.data?.success) {
      const records =
        myAttRes.value.data.data?.records ||
        myAttRes.value.data.data?.history ||
        [];
      const match = Array.isArray(records)
        ? records.find((rec) => {
            if (!rec?.date) return false;
            const parsed = new Date(rec.date);
            if (Number.isNaN(parsed.getTime())) return false;
            return getIndiaDateKey(parsed) === targetDateKey;
          })
        : null;
      setTodayRecord(match || null);
    } else {
      setTodayRecord(null);
    }
    setAttendanceLoading(false);

    if (countRes.status === "fulfilled" && countRes.value?.data?.success) {
      const notificationCount = Number(countRes.value.data.data?.unreadCount || 0);
      const noticeCount = noticeCountRes.status === "fulfilled" && noticeCountRes.value?.data?.success
        ? Number(noticeCountRes.value.data.data?.unreadCount || 0) : 0;
      setUnreadCount(notificationCount + noticeCount);
    }
    if (announceRes.status === "fulfilled" && announceRes.value?.data?.success) {
      setLatestAnnouncement(announceRes.value.data.data || null);
    }
  }, []);

  useEffect(() => {
    loadDashboard(schoolDateKey);
  }, [schoolDateKey, loadDashboard]);

  const openNotifications = async () => {
    setNotifModalOpen(true);
    setNotificationsLoading(true);
    // Load independently; opening the bell never consumes read receipts.
    const [notifRes, announceRes] = await Promise.allSettled([
      api.get("/notifications?limit=10"),
      api.get("/announcements/latest"),
    ]);
    if (notifRes.status === "fulfilled" && notifRes.value?.data?.success) {
      setNotifications(notifRes.value.data.data?.notifications || []);
    }
    if (announceRes.status === "fulfilled" && announceRes.value?.data?.success) {
      setLatestAnnouncement(announceRes.value.data.data || null);
    }
    setNotificationsLoading(false);
  };

  const handleSelectNotification = async (item) => {
    setNotifModalOpen(false);
    if (item.kind === "announcement") {
      navigate("/teacher/notices");
      return;
    }
    if (item.kind === "notification" && item.raw?._id) {
      try {
        await api.put(`/notifications/${item.raw._id}/read`);
        setNotifications((prev) => prev.filter((n) => n._id !== item.raw._id));
        setUnreadCount((prev) => Math.max(0, prev - 1));
        window.dispatchEvent(new Event("notification-updated"));
      } catch {
        // Non-blocking
      }
      if (item.raw.link) navigate(item.raw.link);
    }
  };

  const handleMarkPresent = () => {
    if (todayRecord || markingState !== "idle") return;
    if (!navigator.geolocation) {
      addToast("Geolocation is not supported by your browser.", "error");
      return;
    }

    setMarkingState("locating");
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          setMarkingState("marking");
          const res = await api.post("/attendance/staff/self-mark", {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
          if (res.data?.success) {
            addToast(res.data.message || "Attendance marked successfully.", "success");
            await loadDashboard(schoolDateKey);
          }
        } catch (error) {
          addToast(
            error.response?.data?.message || "Failed to mark attendance.",
            "error"
          );
        } finally {
          setMarkingState("idle");
        }
      },
      () => {
        setMarkingState("idle");
        addToast(
          "Location access denied or unavailable. Please enable GPS.",
          "error"
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const isMarked = Boolean(todayRecord);
  const statusText = attendanceLoading
    ? "Checking today's record..."
    : isMarked
      ? `${todayRecord.status || "Present"}${
          todayRecord.checkInTime || todayRecord.createdAt
            ? ` · ${formatPunchTime(todayRecord.checkInTime || todayRecord.createdAt)}`
            : ""
        }`
      : "Not marked yet";

  const alertCount = Number(absenceData?.totalAlertCount || 0);
  const hasAbsenceAlert = alertCount > 0;
  const primaryClass = classTeacherOf[0]?.name;
  const roleLabel = primaryClass ? "Class Teacher" : "Subject Teacher";
  const showNoticesDot = unreadCount > 0;

  const heroContent = (
    <div className="tp-greeting">
      <div className="tp-avatar" aria-hidden="true">
        {user?.photo || user?.profilePicture ? (
          <img src={user.photo || user.profilePicture} alt="" />
        ) : (
          <User size={44} strokeWidth={1.7} />
        )}
      </div>
      <div className="tp-greet-text">
        <p className="tp-greet-label">{getSchoolGreeting(now)}</p>
        <h1 className="tp-hero-name">{user?.name || "Teacher"}</h1>
        <p className="tp-hero-role">
          <span>{roleLabel}</span>
          {primaryClass && (
            <>
              <i aria-hidden="true" />
              <span>Class {primaryClass}</span>
            </>
          )}
        </p>
      </div>
    </div>
  );

  return (
    <TeacherShell
      heroContent={heroContent}
      externalAbsenceData={absenceData}
      externalUnreadCount={unreadCount}
      onBellClick={openNotifications}
    >
      {/* Today's Attendance Card */}
      <section
        className={`tp-checkin ${isMarked ? "is-done" : ""}`}
        aria-label="Today's personal attendance"
      >
        <div className="tp-calendar" aria-hidden="true">
          {getSchoolDayNumber(now)}
          <span className="tp-calendar-check">
            <Check size={16} strokeWidth={3} />
          </span>
        </div>

        <div className="tp-checkin-info">
          <h2>Today&apos;s Attendance</h2>
          <span className="tp-mobile-date">{formatSchoolDate(now)}</span>
          <p className="tp-status">{statusText}</p>
        </div>

        <div className="tp-checkin-action">
          <button
            type="button"
            className="tp-mark-btn"
            onClick={handleMarkPresent}
            disabled={isMarked || attendanceLoading || markingState !== "idle"}
          >
            {markingState !== "idle" ? (
              <>
                <Loader2 size={19} className="animate-spin" aria-hidden="true" />
                <span>{markingState === "locating" ? "Locating..." : "Marking..."}</span>
              </>
            ) : isMarked ? (
              <>
                <CheckCircle2 size={20} aria-hidden="true" />
                <span>{todayRecord.status || "Present"}</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={20} aria-hidden="true" />
                <span>Mark Present</span>
              </>
            )}
          </button>
          <span className="tp-checkin-note">
            {isMarked
              ? "Verified on school server"
              : "GPS-verified personal punch"}
          </span>
        </div>
      </section>

      {/* Quick Access — exact 4 illustrated tiles in order */}
      <section className="tp-quick" aria-labelledby="tp-quick-title">
        <h2 id="tp-quick-title" className="tp-section-title">
          Quick Access
        </h2>
        <div className="tp-grid">
          <button
            type="button"
            className="tp-module"
            onClick={() => navigate("/attendance")}
          >
            <span className="tp-tile">
              <img src={attendanceIcon} alt="" />
            </span>
            <span>Student Attendance</span>
          </button>

          <button
            type="button"
            className="tp-module"
            onClick={() => navigate("/teacher/homework")}
          >
            <span className="tp-tile">
              <img src={homeworkIcon} alt="" />
            </span>
            <span>Homework</span>
          </button>

          <button
            type="button"
            className="tp-module"
            onClick={() => navigate("/teacher/timetable")}
          >
            <span className="tp-tile">
              <img src={classesIcon} alt="" />
            </span>
            <span>My Classes</span>
          </button>

          <button
            type="button"
            className="tp-module"
            onClick={() => navigate("/teacher/notices")}
          >
            <span className="tp-tile">
              <img src={noticesIcon} alt="" />
              {showNoticesDot && <span className="tp-tile-dot" aria-hidden="true" />}
            </span>
            <span>Notices</span>
          </button>
        </div>
      </section>

      {/* Extended Absence Alert Banner */}
      <button
        type="button"
        className={`tp-alert ${!hasAbsenceAlert && absenceData ? "is-clear" : ""}`}
        onClick={() => setAbsenceModalOpen(true)}
      >
        <span className="tp-warning" aria-hidden="true">
          {hasAbsenceAlert || !absenceData ? (
            <AlertTriangle size={22} />
          ) : (
            <CheckCircle2 size={22} />
          )}
        </span>
        <span className="tp-alert-text">
          <h2>Extended Absence</h2>
          <p>
            {absenceLoading
              ? "Checking consecutive absence records..."
              : !absenceData
                ? "Extended absence summary is currently unavailable."
                : hasAbsenceAlert
                  ? `${alertCount} ${alertCount === 1 ? "student" : "students"} absent for more than 7 working days.`
                  : "No students absent for more than 7 working days."}
          </p>
        </span>
        <span className="tp-report-link">
          <span>View Absence Report</span>
          <ChevronRight size={17} aria-hidden="true" />
        </span>
      </button>

      <TeacherNotificationModal
        isOpen={notifModalOpen}
        onClose={() => setNotifModalOpen(false)}
        absenceData={absenceData}
        absenceLoading={absenceLoading}
        notifications={notifications}
        notificationsLoading={notificationsLoading}
        latestAnnouncement={latestAnnouncement}
        onOpenAbsenceReport={() => {
          setNotifModalOpen(false);
          setAbsenceModalOpen(true);
        }}
        onSelectNotification={handleSelectNotification}
        onViewAllNotices={() => { setNotifModalOpen(false); navigate("/teacher/notices"); }}
      />

      <ExtendedAbsenceModal
        isOpen={absenceModalOpen}
        onClose={() => setAbsenceModalOpen(false)}
        absenceData={absenceData}
        loading={absenceLoading}
      />
    </TeacherShell>
  );
};

export default TeacherDashboard;
