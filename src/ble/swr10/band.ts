import { Subscription } from "react-native-ble-plx";
import {
  getConnectedDevice,
  monitorCharacteristic,
  writeCharacteristic,
} from "../bleManager";
import * as C from "./constants";
import {
  AccelData,
  AlarmConfig,
  BandEvent,
  BandMode,
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  dateToBandSeconds,
  decodeAlarms,
  decodeNightMode,
  encodeAlarms,
  encodeNightMode,
  encodeVibration,
  encodeCallVibration,
  encodeNotificationClear,
  type NightModeConfig,
  parseBandMode,
  parseAccelData,
  parseEvent,
  readStringFromBytes,
  readUint8,
  readUint16LE,
  readUint32LE,
  writeUint8,
  writeUint32LE,
  bandSecondsToDate,
} from "./protocol";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ─── Read helpers ───────────────────────────────────────────────────────────

async function readChar(serviceUUID: string, charUUID: string): Promise<Uint8Array> {
  const device = getConnectedDevice();
  if (!device) throw new Error("Dispositivo não conectado");

  const char = await device.readCharacteristicForService(serviceUUID, charUUID);
  if (!char.value) throw new Error("Leitura retornou vazio");
  return base64ToBytes(char.value);
}

async function readString(serviceUUID: string, charUUID: string): Promise<string> {
  const bytes = await readChar(serviceUUID, charUUID);
  return readStringFromBytes(bytes);
}

// ─── Device Information ─────────────────────────────────────────────────────

export async function readBatteryLevel(): Promise<number> {
  const bytes = await readChar(C.BATTERY_SERVICE, C.BATTERY_LEVEL);
  return readUint8(bytes, 0);
}

export async function readFirmwareRevision(): Promise<string> {
  return readString(C.DEVICE_INFO_SERVICE, C.FIRMWARE_REVISION);
}

export async function readHardwareRevision(): Promise<string> {
  return readString(C.DEVICE_INFO_SERVICE, C.HARDWARE_REVISION);
}

export async function readSoftwareRevision(): Promise<string> {
  return readString(C.DEVICE_INFO_SERVICE, C.SOFTWARE_REVISION);
}

export async function readManufacturerName(): Promise<string> {
  return readString(C.DEVICE_INFO_SERVICE, C.MANUFACTURER_NAME);
}

export async function readDeviceName(): Promise<string> {
  return readString(C.GA_SERVICE, C.GA_DEVICE_NAME);
}

// ─── AA Device Service ──────────────────────────────────────────────────────

export async function readAASVersion(): Promise<number> {
  const bytes = await readChar(C.AA_SERVICE, C.AA_VERSION);
  return readUint16LE(bytes, 0);
}

export async function readAASSmartLink(): Promise<number> {
  const bytes = await readChar(C.AA_SERVICE, C.AA_SMART_LINK);
  return readUint8(bytes, 0);
}

export async function readAASProductId(): Promise<string> {
  return readString(C.AA_SERVICE, C.AA_PRODUCT_ID);
}

export async function readAASData(): Promise<string> {
  return readString(C.AA_SERVICE, C.AA_DATA);
}

// ─── AH Service (main) ─────────────────────────────────────────────────────

export async function readProtocolVersion(): Promise<number> {
  const bytes = await readChar(C.AH_SERVICE, C.AH_PROTOCOL_VERSION);
  return readUint8(bytes, 0);
}

export async function readMode(): Promise<BandMode> {
  const bytes = await readChar(C.AH_SERVICE, C.AH_MODE);
  return parseBandMode(readUint8(bytes, 0));
}

export async function readCurrentTime(): Promise<{ bandSeconds: number; date: Date; deltaMs: number }> {
  const bytes = await readChar(C.AH_SERVICE, C.AH_CURRENT_TIME);
  const bandSeconds = readUint32LE(bytes, 0);
  const deviceDate = bandSecondsToDate(bandSeconds);
  const deltaMs = deviceDate.getTime() - Date.now();
  return { bandSeconds, date: deviceDate, deltaMs };
}

export async function readUptime(): Promise<{ seconds: number; startedAt: Date }> {
  const bytes = await readChar(C.AH_SERVICE, C.AH_DEBUG);
  const seconds = readUint32LE(bytes, 0);
  const startedAt = new Date(Date.now() - seconds * 1000);
  return { seconds, startedAt };
}

// ─── Write commands ─────────────────────────────────────────────────────────

export async function setMode(mode: BandMode): Promise<void> {
  const data = writeUint8(mode);
  await writeCharacteristic(C.AH_SERVICE, C.AH_MODE, bytesToBase64(data));
}

export async function syncTime(): Promise<void> {
  const bandSeconds = dateToBandSeconds(new Date());
  const data = writeUint32LE(bandSeconds);
  await writeCharacteristic(C.AH_SERVICE, C.AH_CURRENT_TIME, bytesToBase64(data));
}

export async function setCurrentTime(bandSeconds: number): Promise<void> {
  const data = writeUint32LE(bandSeconds);
  await writeCharacteristic(C.AH_SERVICE, C.AH_CURRENT_TIME, bytesToBase64(data));
}

export async function setAccInterval(interval: number): Promise<void> {
  const data = writeUint32LE(interval);
  await writeCharacteristic(C.AH_SERVICE, C.AH_ACCEL_DATA, bytesToBase64(data));
}

export async function readAlarms(): Promise<{ configs: AlarmConfig[]; rawHex: string }> {
  const bytes = await readChar(C.AH_SERVICE, C.AH_ALARM);
  return { configs: decodeAlarms(bytes), rawHex: bytesToHex(bytes) };
}

export type AlarmWriteLog = {
  sentHex: string;
  confirmedHex: string;
  confirmed: AlarmConfig[];
};

export async function writeAlarms(configs: AlarmConfig[]): Promise<AlarmWriteLog> {
  await syncTime();
  await sleep(300);

  const data = encodeAlarms(configs);
  const sentHex = bytesToHex(data);
  console.log("[alarm] sent:", sentHex);
  await writeCharacteristic(C.AH_SERVICE, C.AH_ALARM, bytesToBase64(data));

  await sleep(200);

  const { configs: confirmed, rawHex: confirmedHex } = await readAlarms();
  console.log("[alarm] confirmed:", confirmedHex, confirmed);

  return { sentHex, confirmedHex, confirmed };
}

// ─── Night Mode ─────────────────────────────────────────────────────────────

export async function readNightMode(): Promise<{ config: NightModeConfig; rawHex: string }> {
  const bytes = await readChar(C.AH_SERVICE, C.AH_AUTO_NIGHT_MODE);
  return { config: decodeNightMode(bytes), rawHex: bytesToHex(bytes) };
}

export async function writeNightMode(config: NightModeConfig): Promise<string> {
  const data = encodeNightMode(config);
  const hex = bytesToHex(data);
  console.log("[nightmode] sent:", hex);
  await writeCharacteristic(C.AH_SERVICE, C.AH_AUTO_NIGHT_MODE, bytesToBase64(data));
  return hex;
}

// ─── Link Loss (service 0x1803) ─────────────────────────────────────────────

export async function setLinkLossAlert(enabled: boolean): Promise<void> {
  const level = enabled ? 0x02 : 0x00;
  const data = writeUint8(level);
  console.log("[linkloss] alert level:", enabled ? "High (0x02)" : "No Alert (0x00)");
  await writeCharacteristic(C.LINK_LOSS_SERVICE, C.ALERT_LEVEL, bytesToBase64(data));
}

// ─── Vibration ──────────────────────────────────────────────────────────────

export async function sendVibration(count: number): Promise<string> {
  const data = encodeVibration(count);
  const hex = bytesToHex(data);
  console.log("[vibration] sent:", hex);
  await writeCharacteristic(C.AH_SERVICE, C.AH_NOTIFICATION, bytesToBase64(data));
  return hex;
}

export async function sendCallVibration(): Promise<string> {
  const data = encodeCallVibration();
  const hex = bytesToHex(data);
  console.log("[call] vibration sent:", hex);
  await writeCharacteristic(C.AH_SERVICE, C.AH_NOTIFICATION, bytesToBase64(data));
  return hex;
}

export async function sendNotificationClear(): Promise<string> {
  const data = encodeNotificationClear();
  const hex = bytesToHex(data);
  console.log("[notification] clear sent:", hex);
  await writeCharacteristic(C.AH_SERVICE, C.AH_NOTIFICATION, bytesToBase64(data));
  return hex;
}

// ─── Notifications (monitor) ────────────────────────────────────────────────

export function monitorEvents(onEvent: (event: BandEvent) => void): Subscription {
  return monitorCharacteristic(C.AH_SERVICE, C.AH_EVENT, (b64) => {
    if (!b64) return;
    const bytes = base64ToBytes(b64);
    onEvent(parseEvent(bytes));
  });
}

export function monitorAccel(onData: (data: AccelData) => void): Subscription {
  return monitorCharacteristic(C.AH_SERVICE, C.AH_ACCEL_DATA, (b64) => {
    if (!b64) return;
    const bytes = base64ToBytes(b64);
    onData(parseAccelData(bytes));
  });
}

export function monitorData(onData: (hex: string) => void): Subscription {
  return monitorCharacteristic(C.AH_SERVICE, C.AH_DATA, (b64) => {
    if (!b64) return;
    const bytes = base64ToBytes(b64);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");
    onData(hex);
  });
}

export function monitorDebug(onData: (uptimeSeconds: number) => void): Subscription {
  return monitorCharacteristic(C.AH_SERVICE, C.AH_DEBUG, (b64) => {
    if (!b64) return;
    const bytes = base64ToBytes(b64);
    onData(readUint32LE(bytes, 0));
  });
}

// ─── Batch read all device info ─────────────────────────────────────────────

export type DeviceInfo = {
  batteryLevel: number;
  firmwareRevision: string;
  hardwareRevision: string;
  softwareRevision: string;
  manufacturerName: string;
  deviceName: string;
  protocolVersion: number;
  mode: BandMode;
  currentTime: { bandSeconds: number; date: Date; deltaMs: number };
  uptime: { seconds: number; startedAt: Date };
  aasVersion: number;
  aasProductId: string;
};

export async function readAllDeviceInfo(): Promise<DeviceInfo> {
  const [
    batteryLevel,
    firmwareRevision,
    hardwareRevision,
    softwareRevision,
    manufacturerName,
    deviceName,
    protocolVersion,
    mode,
    currentTime,
    uptime,
    aasVersion,
    aasProductId,
  ] = await Promise.all([
    readBatteryLevel(),
    readFirmwareRevision(),
    readHardwareRevision(),
    readSoftwareRevision(),
    readManufacturerName(),
    readDeviceName(),
    readProtocolVersion(),
    readMode(),
    readCurrentTime(),
    readUptime(),
    readAASVersion(),
    readAASProductId(),
  ]);

  return {
    batteryLevel,
    firmwareRevision,
    hardwareRevision,
    softwareRevision,
    manufacturerName,
    deviceName,
    protocolVersion,
    mode,
    currentTime,
    uptime,
    aasVersion,
    aasProductId,
  };
}
