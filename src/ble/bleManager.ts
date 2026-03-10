import { PermissionsAndroid, Platform } from "react-native";
import { BleError, BleManager, Device, Subscription } from "react-native-ble-plx";

let _manager: BleManager | null = null;

function getManager(): BleManager {
  if (!_manager) {
    _manager = new BleManager();
  }
  return _manager;
}

export async function requestPermissions() {
  if (Platform.OS === "android") {
    await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    ]);
  }
}

export function stopScan() {
  getManager().stopDeviceScan();
}

export function scanForDevices(onFound: (device: Device) => void) {
  const manager = getManager();
  const seen = new Set<string>();

  manager.startDeviceScan(null, { allowDuplicates: false }, (error: BleError | null, device: Device | null) => {
    if (error) {
      console.warn("BLE scan error:", error);
      return;
    }

    if (device && !seen.has(device.id)) {
      seen.add(device.id);
      onFound(device);
    }
  });
}

// ─── Types ────────────────────────────────────────────────────────────────────

export type CharInfo = {
  uuid: string;
  isNotifiable: boolean;
  isWritableWithResponse: boolean;
  isReadable: boolean;
};

export type ServiceInfo = {
  uuid: string;
  isPrimary: boolean;
  characteristics: CharInfo[];
};

// ─── Device store ──────────────────────────────────────────────────────────────

let _pendingDevice: Device | null = null;
let _connectedDevice: Device | null = null;

export function setPendingDevice(device: Device) {
  _pendingDevice = device;
}

export function getPendingDevice(): Device | null {
  return _pendingDevice;
}

export function getConnectedDevice(): Device | null {
  return _connectedDevice;
}

// ─── Connection ────────────────────────────────────────────────────────────────

export async function connectAndDiscover(): Promise<ServiceInfo[]> {
  if (!_pendingDevice) throw new Error("Nenhum dispositivo selecionado");

  const connected = await _pendingDevice.connect();
  const discovered = await connected.discoverAllServicesAndCharacteristics();
  _connectedDevice = discovered;

  const services = await discovered.services();
  const result: ServiceInfo[] = [];

  for (const service of services) {
    const chars = await service.characteristics();
    result.push({
      uuid: service.uuid,
      isPrimary: service.isPrimary,
      characteristics: chars.map((c) => ({
        uuid: c.uuid,
        isNotifiable: c.isNotifiable,
        isWritableWithResponse: c.isWritableWithResponse,
        isReadable: c.isReadable,
      })),
    });
  }

  return result;
}

export async function disconnectDevice(): Promise<void> {
  if (_connectedDevice) {
    await _connectedDevice.cancelConnection();
    _connectedDevice = null;
  }
}

// ─── Monitor ───────────────────────────────────────────────────────────────────

export function monitorCharacteristic(
  serviceUUID: string,
  charUUID: string,
  onData: (value: string | null) => void
): Subscription {
  if (!_connectedDevice) throw new Error("Nenhum dispositivo conectado");

  return _connectedDevice.monitorCharacteristicForService(
    serviceUUID,
    charUUID,
    (error, char) => {
      if (error) {
        console.warn("Monitor error:", error);
        return;
      }
      onData(char?.value ?? null);
    }
  );
}

// ─── Write ─────────────────────────────────────────────────────────────────────

export async function writeCharacteristic(
  serviceUUID: string,
  charUUID: string,
  base64Value: string
): Promise<void> {
  if (!_connectedDevice) throw new Error("Nenhum dispositivo conectado");

  await _connectedDevice.writeCharacteristicWithResponseForService(
    serviceUUID,
    charUUID,
    base64Value
  );
}
