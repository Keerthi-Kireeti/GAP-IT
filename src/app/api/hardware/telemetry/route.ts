import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";

type SensorPayload = {
  deviceId?: string;
  firmwareVersion?: string;
  temperatureC?: number;
  pressureHpa?: number;
  pitchDeg?: number;
  rollDeg?: number;
  accelerometer?: { x?: number; y?: number; z?: number };
  gyroscope?: { x?: number; y?: number; z?: number };
  sensorHealth?: Record<string, boolean | string>;
};

const inMemoryRequests = new Map<string, number>();

function validToken(request: NextRequest) {
  const configured = process.env.GAPIT_DEVICE_TOKEN;
  const authorization = request.headers.get("authorization");
  if (!configured || !authorization?.startsWith("Bearer ")) return false;
  const supplied = authorization.slice("Bearer ".length).trim();
  const a = Buffer.from(supplied);
  const b = Buffer.from(configured);
  return a.length === b.length && timingSafeEqual(a, b);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validatePayload(value: unknown): SensorPayload | null {
  if (!value || typeof value !== "object") return null;
  const payload = value as SensorPayload;
  if (payload.deviceId !== undefined && (typeof payload.deviceId !== "string" || payload.deviceId.length > 80)) return null;
  if (payload.firmwareVersion !== undefined && typeof payload.firmwareVersion !== "string") return null;
  const numericKeys = ["temperatureC", "pressureHpa", "pitchDeg", "rollDeg"] as const;
  for (const key of numericKeys) {
    if (payload[key] !== undefined && !finiteNumber(payload[key])) return null;
  }
  for (const key of ["accelerometer", "gyroscope"] as const) {
    const vector = payload[key];
    if (vector !== undefined) {
      if (!vector || typeof vector !== "object") return null;
      for (const axis of ["x", "y", "z"] as const) {
        if (vector[axis] !== undefined && !finiteNumber(vector[axis])) return null;
      }
    }
  }
  if (payload.sensorHealth !== undefined && (!payload.sensorHealth || typeof payload.sensorHealth !== "object")) return null;
  return payload;
}

async function supabaseRequest(path: string, method: "GET" | "POST" | "PATCH", body?: unknown) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase server environment is not configured");
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      ...(method === "POST" || method === "PATCH" ? { prefer: "return=minimal,resolution=merge-duplicates" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Supabase REST ${response.status}: ${detail}`);
  }
  if (method === "GET") return response.json();
  return null;
}

export async function POST(request: NextRequest) {
  if (!validToken(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const remote = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const previous = inMemoryRequests.get(remote) ?? 0;
  if (now - previous < 400) return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  inMemoryRequests.set(remote, now);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const payload = validatePayload(json);
  if (!payload) return NextResponse.json({ error: "Invalid telemetry payload" }, { status: 400 });

  const deviceId = payload.deviceId || "gapit-esp32-01";
  const receivedAt = new Date().toISOString();
  const sensorHealth = payload.sensorHealth || {};

  try {
    await supabaseRequest("hardware_devices", "POST", [{
      device_id: deviceId,
      name: "GAP-IT ESP32",
      firmware_version: payload.firmwareVersion,
      last_seen_at: receivedAt,
      online: true,
      sensor_health: sensorHealth,
      updated_at: receivedAt,
    }]);

    await supabaseRequest("hardware_telemetry", "POST", [{
      device_id: deviceId,
      received_at: receivedAt,
      temperature_c: payload.temperatureC,
      pressure_hpa: payload.pressureHpa,
      pitch_deg: payload.pitchDeg,
      roll_deg: payload.rollDeg,
      ax: payload.accelerometer?.x,
      ay: payload.accelerometer?.y,
      az: payload.accelerometer?.z,
      gx: payload.gyroscope?.x,
      gy: payload.gyroscope?.y,
      gz: payload.gyroscope?.z,
      sensor_health: sensorHealth,
    }]);

    return NextResponse.json({ ok: true, deviceId, receivedAt }, { status: 201 });
  } catch (error) {
    console.error("Telemetry insertion failed", error);
    return NextResponse.json({ error: "Database insertion failed" }, { status: 500 });
  }
}

export async function GET() {
  try {
    const devices = await supabaseRequest(
      "hardware_devices?select=*&order=last_seen_at.desc",
      "GET",
    );
    const telemetry = await supabaseRequest(
      "hardware_telemetry?select=*&order=received_at.desc&limit=100",
      "GET",
    );
    return NextResponse.json({ devices, telemetry });
  } catch (error) {
    console.error("Telemetry read failed", error);
    return NextResponse.json({ error: "Database read failed" }, { status: 500 });
  }
}
