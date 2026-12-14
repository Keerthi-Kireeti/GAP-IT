#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include "GAPIT_secrets.h"

static const char* TELEMETRY_PATH = "/api/hardware/telemetry";
static const unsigned long TELEMETRY_INTERVAL_MS = 500;
static unsigned long lastTelemetryAttempt = 0;

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi disconnected; reconnecting...");
    WiFi.reconnect();
    delay(250);
    return;
  }

  const unsigned long now = millis();
  if (now - lastTelemetryAttempt < TELEMETRY_INTERVAL_MS) return;
  lastTelemetryAttempt = now;

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  if (!http.begin(client, String(API_BASE_URL) + TELEMETRY_PATH)) {
    Serial.println("HTTP setup failed");
    return;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + GAPIT_DEVICE_TOKEN);

  String payload = "{\"deviceId\":\"gapit-esp32-01\",\"firmwareVersion\":\"2.0\",\"temperatureC\":0,\"pressureHpa\":0,\"pitchDeg\":0,\"rollDeg\":0,\"accelerometer\":{\"x\":0,\"y\":0,\"z\":0},\"gyroscope\":{\"x\":0,\"y\":0,\"z\":0},\"sensorHealth\":{\"wifi\":\"ok\",\"mpu6500\":\"unknown\",\"bmp280\":\"unknown\",\"oled\":\"unknown\"}}";
  int status = http.POST(payload);
  if (status > 0) {
    Serial.printf("Telemetry HTTP %d\n", status);
  } else {
    Serial.printf("Telemetry failed: %s\n", http.errorToString(status).c_str());
  }
  http.end();
}
