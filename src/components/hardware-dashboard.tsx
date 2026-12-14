"use client";

import { useEffect, useMemo, useState } from "react";
import { IconActivity, IconAlertTriangle, IconGauge, IconWifi } from "@tabler/icons-react";
import { motion } from "motion/react";
import { useT } from "@/lib/i18n/provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

type HardwareDevice = {
  device_id: string;
  online: boolean;
  last_seen_at: string | null;
  sensor_health: Record<string, string | boolean>;
};

type HardwareTelemetry = {
  id: number;
  device_id: string;
  received_at: string;
  temperature_c: number | null;
  pressure_hpa: number | null;
  pitch_deg: number | null;
  roll_deg: number | null;
  ax: number | null;
  ay: number | null;
  az: number | null;
  gx: number | null;
  gy: number | null;
  gz: number | null;
  sensor_health: Record<string, string | boolean>;
};

type HardwareSnapshot = {
  devices: HardwareDevice[];
  telemetry: HardwareTelemetry[];
};

let realtimeChannelSequence = 0;

const cardClass = "emerald-card rounded-2xl border p-4 md:p-5";

function mergeSnapshot(current: HardwareSnapshot, next: HardwareSnapshot): HardwareSnapshot {
  const devices = new Map(current.devices.map((device) => [device.device_id, device]));
  for (const device of next.devices) devices.set(device.device_id, device);

  const telemetry = new Map(current.telemetry.map((reading) => [reading.id, reading]));
  for (const reading of next.telemetry) telemetry.set(reading.id, reading);

  return {
    devices: [...devices.values()].sort((a, b) =>
      (b.last_seen_at ?? "").localeCompare(a.last_seen_at ?? ""),
    ),
    telemetry: [...telemetry.values()]
      .sort((a, b) => b.received_at.localeCompare(a.received_at))
      .slice(0, 100),
  };
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

function StatusPill({ online }: { online: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${online ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"}`}>
      <span className={`size-2 rounded-full ${online ? "animate-pulse bg-emerald-500" : "bg-rose-500"}`} />
      {online ? "Online" : "Offline"}
    </span>
  );
}

function MetricCard({
  label,
  value,
  unit,
  icon,
}: {
  label: string;
  value: number | null;
  unit: string;
  icon: React.ReactNode;
}) {
  return (
    <div className={`${cardClass} min-w-0`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className="mt-2 truncate font-mono text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
            {value === null ? "—" : value.toFixed(2)}
            <span className="ml-1 text-sm font-medium text-slate-500">{unit}</span>
          </p>
        </div>
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--soft-teal)] text-[var(--primary-dark)]">
          {icon}
        </span>
      </div>
    </div>
  );
}

function BubbleLevel({ pitch, roll }: { pitch: number | null; roll: number | null }) {
  const safePitch = pitch ?? 0;
  const safeRoll = roll ?? 0;
  const range = 20;
  const bubbleX = 85 + (Math.max(-range, Math.min(range, safeRoll)) / range) * 53;
  const bubbleY = 85 - (Math.max(-range, Math.min(range, safePitch)) / range) * 53;
  const level = pitch !== null && roll !== null && Math.abs(pitch) <= 1 && Math.abs(roll) <= 1;

  return (
    <section className={`${cardClass} flex flex-col items-center`}>
      <div className="w-full">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Electronic bubble level</p>
        <h2 className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">Instrument orientation</h2>
      </div>
      <svg aria-label={`Bubble level: pitch ${safePitch.toFixed(2)} degrees, roll ${safeRoll.toFixed(2)} degrees`} className="mt-2 size-52 max-w-full" role="img" viewBox="0 0 170 170">
        <circle cx="85" cy="85" r="68" fill="var(--surface)" stroke="var(--border)" strokeWidth="2" />
        <circle cx="85" cy="85" r="52" fill="none" stroke="var(--border)" strokeDasharray="3 5" />
        <line x1="17" x2="153" y1="85" y2="85" stroke="var(--border)" strokeWidth="1" />
        <line x1="85" x2="85" y1="17" y2="153" stroke="var(--border)" strokeWidth="1" />
        <circle cx="85" cy="85" r="4" fill="var(--muted)" />
        <motion.g
          animate={{ x: bubbleX - 85, y: bubbleY - 85 }}
          transition={{ type: "spring", stiffness: 280, damping: 28, mass: 0.3 }}
        >
          <circle
            cx="85"
            cy="85"
            r="11"
            fill={level ? "#10b981" : "#f59e0b"}
            fillOpacity="0.9"
            stroke="white"
            strokeWidth="2"
          />
        </motion.g>
      </svg>
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${level ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300"}`}>
          {pitch === null || roll === null ? "Waiting for orientation" : level ? "Level" : "Tilt detected"}
        </span>
        <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
          P {pitch === null ? "—" : `${pitch.toFixed(1)}°`} / R {roll === null ? "—" : `${roll.toFixed(1)}°`}
        </span>
      </div>
      <p className="mt-3 text-center text-[11px] leading-5 text-slate-500 dark:text-slate-400">
        Bubble position follows the ESP32 pitch and roll. Green means both are within ±1° of level.
      </p>
    </section>
  );
}

function AxisCard({
  title,
  values,
  unit,
}: {
  title: string;
  values: [number | null, number | null, number | null];
  unit: string;
}) {
  return (
    <section className={cardClass}>
      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
      <div className="mt-4 grid grid-cols-3 gap-3">
        {values.map((value, index) => (
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800" key={index}>
            <p className="text-[10px] font-semibold uppercase text-slate-500">{["X", "Y", "Z"][index]}</p>
            <p className="mt-1 font-mono text-sm tabular-nums text-slate-900 dark:text-white">
              {value === null ? "—" : value.toFixed(3)}
              <span className="ml-1 text-[10px] text-slate-500">{unit}</span>
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function HardwareDashboard() {
  const { t } = useT();
  const [snapshot, setSnapshot] = useState<HardwareSnapshot>({ devices: [], telemetry: [] });
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "connected" | "fallback">("connecting");
  const [error, setError] = useState("");
  const [, setClock] = useState(0);

  useEffect(() => {
    let active = true;
    let requestInFlight = false;
    let controller: AbortController | null = null;

    const refresh = async () => {
      if (requestInFlight) return;
      requestInFlight = true;
      controller?.abort();
      controller = new AbortController();
      try {
        const response = await fetch("/api/hardware/telemetry", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Telemetry request failed (${response.status})`);
        const result = (await response.json()) as HardwareSnapshot;
        if (!Array.isArray(result.devices) || !Array.isArray(result.telemetry)) {
          throw new Error("Telemetry response had an invalid shape");
        }
        if (active) {
          setSnapshot((current) => mergeSnapshot(current, result));
          setError("");
        }
      } catch (cause) {
        if (active && !(cause instanceof DOMException && cause.name === "AbortError")) {
          setError(cause instanceof Error ? cause.message : "Unable to load ESP32 telemetry");
        }
      } finally {
        requestInFlight = false;
      }
    };

    void refresh();
    const pollTimer = window.setInterval(() => void refresh(), 5000);
    const clockTimer = window.setInterval(() => setClock((value) => value + 1), 1000);
    const supabase = getSupabaseBrowserClient();
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;

    if (!supabase) {
      setRealtimeStatus("fallback");
    } else {
      channel = supabase
        .channel(`gapit-live-hardware-dashboard-${++realtimeChannelSequence}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "hardware_telemetry" },
          (payload) => {
            setSnapshot((current) =>
              mergeSnapshot(current, {
                devices: [],
                telemetry: [payload.new as HardwareTelemetry],
              }),
            );
          },
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "hardware_devices" },
          (payload) => {
            if (payload.eventType === "DELETE") return;
            setSnapshot((current) =>
              mergeSnapshot(current, {
                devices: [payload.new as HardwareDevice],
                telemetry: [],
              }),
            );
          },
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === "SUBSCRIBED") {
            setRealtimeStatus("connected");
            void refresh();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            setRealtimeStatus("fallback");
          } else {
            setRealtimeStatus("connecting");
          }
        });
    }

    return () => {
      active = false;
      window.clearInterval(pollTimer);
      window.clearInterval(clockTimer);
      controller?.abort();
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, []);

  const device = snapshot.devices[0];
  const recent = useMemo(
    () => snapshot.telemetry.filter((row) => row.device_id === device?.device_id),
    [device?.device_id, snapshot.telemetry],
  );
  const latest = recent[0];
  const ageMs = latest ? Date.now() - new Date(latest.received_at).getTime() : Number.POSITIVE_INFINITY;
  const online = Boolean(latest && ageMs <= 5000);
  const temperaturePoints = recent
    .slice(0, 30)
    .reverse()
    .filter((row) => row.temperature_c !== null);
  const temperatureValues = temperaturePoints.map((row) => row.temperature_c as number);
  const minTemperature = Math.min(...temperatureValues);
  const maxTemperature = Math.max(...temperatureValues);
  const temperatureChartPoints = temperaturePoints.map((row, index) => {
    const x = 20 + (index / Math.max(temperaturePoints.length - 1, 1)) * 660;
    const y = 130 - (((row.temperature_c ?? minTemperature) - minTemperature) / Math.max(maxTemperature - minTemperature, 0.1)) * 100;
    return `${x},${y}`;
  }).join(" ");

  const sensorHealth = latest?.sensor_health ?? device?.sensor_health ?? {};
  const sensorOnline = (name: string) => sensorHealth[name] === true || sensorHealth[name] === "ok";
  const realtimeLabel = realtimeStatus === "connected"
    ? "Supabase Realtime connected"
    : realtimeStatus === "connecting"
      ? "Connecting to Supabase Realtime"
      : "Polling fallback active";

  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-4">
      <header className="mb-5">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-[var(--primary-dark)]">{t("shell.qualityOperations")}</p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-emerald-50 md:text-3xl">ESP32 Live Measurements</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500 dark:text-slate-400">
          Actual sensor telemetry from the connected GAP-IT device. No simulated measurements are shown.
        </p>
      </header>

      <section className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Device</p>
          <h2 className="mt-1 font-semibold text-slate-900 dark:text-white">{device?.device_id ?? "Waiting for ESP32"}</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {latest ? `Last communication ${formatTimestamp(latest.received_at)}` : "No telemetry received yet."}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{realtimeLabel}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill online={online} />
          {realtimeStatus === "connected" ? <IconWifi aria-label="Realtime connected" className="size-5 text-emerald-600" /> : <IconAlertTriangle aria-label="Using polling fallback" className="size-5 text-amber-500" />}
        </div>
      </section>

      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200" role="alert">{error}</p>}

      {!latest ? (
        <section className={`${cardClass} py-12 text-center`}>
          <IconActivity aria-hidden="true" className="mx-auto size-8 text-slate-400" />
          <p className="mt-3 font-semibold text-slate-900 dark:text-white">Waiting for physical telemetry</p>
          <p className="mt-1 text-sm text-slate-500">The dashboard will show readings when the ESP32 sends them.</p>
        </section>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard icon={<IconGauge className="size-5" />} label="Temperature" unit="°C" value={latest.temperature_c} />
            <MetricCard icon={<IconGauge className="size-5" />} label="Pressure" unit="hPa" value={latest.pressure_hpa} />
            <MetricCard icon={<IconActivity className="size-5" />} label="Pitch" unit="°" value={latest.pitch_deg} />
            <MetricCard icon={<IconActivity className="size-5" />} label="Roll" unit="°" value={latest.roll_deg} />
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.4fr)]">
            <BubbleLevel pitch={latest.pitch_deg} roll={latest.roll_deg} />
            <section className={cardClass}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Motion</p>
                  <h2 className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">Gyroscope angular velocity</h2>
                </div>
                <span className="text-xs text-slate-500">degrees per second</span>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3">
                {([
                  ["X", latest.gx],
                  ["Y", latest.gy],
                  ["Z", latest.gz],
                ] as const).map(([axis, value]) => (
                  <div className="rounded-xl bg-slate-50 p-4 text-center dark:bg-slate-800" key={axis}>
                    <p className="text-[10px] font-bold uppercase text-slate-500">{axis} axis</p>
                    <p className="mt-2 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">{value === null ? "—" : value.toFixed(3)}</p>
                    <p className="text-[10px] text-slate-500">°/s</p>
                  </div>
                ))}
              </div>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <AxisCard title="Accelerometer" unit="g" values={[latest.ax, latest.ay, latest.az]} />
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Sensor health</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(["mpu6500", "bmp280", "oled"] as const).map((sensor) => (
                      <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-2 text-[11px] font-medium text-slate-700 dark:bg-slate-900 dark:text-slate-200" key={sensor}>
                        <span className={`size-2 rounded-full ${sensorOnline(sensor) ? "bg-emerald-500" : "bg-rose-500"}`} />
                        {sensor.toUpperCase()}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>

          <section className={cardClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Temperature trend</h2>
              <span className="text-xs text-slate-500">{temperaturePoints.length} actual samples</span>
            </div>
            <div className="mt-3 h-44 rounded-xl bg-slate-50 p-2 dark:bg-slate-800">
              {temperaturePoints.length > 1 ? (
                <svg aria-label="ESP32 temperature history" className="h-full w-full" preserveAspectRatio="none" role="img" viewBox="0 0 700 150">
                  <polyline fill="none" points={temperatureChartPoints} stroke="var(--primary)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
                </svg>
              ) : <p className="grid h-full place-items-center text-xs text-slate-500">Waiting for more actual samples…</p>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
