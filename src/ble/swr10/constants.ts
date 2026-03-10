// ─── AH Service (main band service) ─────────────────────────────────────────
export const AH_SERVICE = "00000200-37cb-11e3-8682-0002a5d5c51b";
export const AH_PROTOCOL_VERSION = "00000201-37cb-11e3-8682-0002a5d5c51b";
export const AH_MODE = "00000202-37cb-11e3-8682-0002a5d5c51b";
export const AH_DATA = "00000203-37cb-11e3-8682-0002a5d5c51b";
export const AH_NOTIFICATION = "00000204-37cb-11e3-8682-0002a5d5c51b";
export const AH_USER_TARGET = "00000205-37cb-11e3-8682-0002a5d5c51b";
export const AH_ALARM = "00000206-37cb-11e3-8682-0002a5d5c51b";
export const AH_ACCEL_DATA = "00000207-37cb-11e3-8682-0002a5d5c51b";
export const AH_CURRENT_TIME = "00000208-37cb-11e3-8682-0002a5d5c51b";
export const AH_EVENT = "00000209-37cb-11e3-8682-0002a5d5c51b";
export const AH_CONTROL_POINT = "00000210-37cb-11e3-8682-0002a5d5c51b";
export const AH_DEBUG = "00000211-37cb-11e3-8682-0002a5d5c51b";
export const AH_AUTO_NIGHT_MODE = "00000212-37cb-11e3-8682-0002a5d5c51b";

// ─── AA Device Service ──────────────────────────────────────────────────────
export const AA_SERVICE = "00000101-37cb-11e3-8682-0002a5d5c51b";
export const AA_VERSION = "00000110-37cb-11e3-8682-0002a5d5c51b";
export const AA_SMART_LINK = "00000111-37cb-11e3-8682-0002a5d5c51b";
export const AA_PRODUCT_ID = "00000112-37cb-11e3-8682-0002a5d5c51b";
export const AA_DATA = "00000113-37cb-11e3-8682-0002a5d5c51b";

// ─── Link Loss Service (standard BLE 0x1803) ────────────────────────────────
export const LINK_LOSS_SERVICE = "00001803-0000-1000-8000-00805f9b34fb";
export const ALERT_LEVEL = "00002a06-0000-1000-8000-00805f9b34fb";

// ─── Battery Service (standard BLE) ────────────────────────────────────────
export const BATTERY_SERVICE = "0000180f-0000-1000-8000-00805f9b34fb";
export const BATTERY_LEVEL = "00002a19-0000-1000-8000-00805f9b34fb";

// ─── Device Information Service (standard BLE) ─────────────────────────────
export const DEVICE_INFO_SERVICE = "0000180a-0000-1000-8000-00805f9b34fb";
export const FIRMWARE_REVISION = "00002a26-0000-1000-8000-00805f9b34fb";
export const HARDWARE_REVISION = "00002a27-0000-1000-8000-00805f9b34fb";
export const SOFTWARE_REVISION = "00002a28-0000-1000-8000-00805f9b34fb";
export const MANUFACTURER_NAME = "00002a29-0000-1000-8000-00805f9b34fb";

// ─── Generic Access Service (standard BLE) ─────────────────────────────────
export const GA_SERVICE = "00001800-0000-1000-8000-00805f9b34fb";
export const GA_DEVICE_NAME = "00002a00-0000-1000-8000-00805f9b34fb";

// ─── UUID name map for display ──────────────────────────────────────────────
export const UUID_NAMES: Record<string, string> = {
  [AH_SERVICE]: "AH Service",
  [AH_PROTOCOL_VERSION]: "Protocol Version",
  [AH_MODE]: "Mode",
  [AH_DATA]: "Data",
  [AH_NOTIFICATION]: "Notification",
  [AH_USER_TARGET]: "User Target",
  [AH_ALARM]: "Alarm",
  [AH_ACCEL_DATA]: "Accelerometer",
  [AH_CURRENT_TIME]: "Current Time",
  [AH_EVENT]: "Event",
  [AH_CONTROL_POINT]: "Control Point",
  [AH_DEBUG]: "Debug / Uptime",
  [AH_AUTO_NIGHT_MODE]: "Auto Night Mode",
  [AA_SERVICE]: "AA Device Service",
  [AA_VERSION]: "AAS Version",
  [AA_SMART_LINK]: "Smart Link",
  [AA_PRODUCT_ID]: "Product ID",
  [AA_DATA]: "AAS Data",
  [LINK_LOSS_SERVICE]: "Link Loss",
  [ALERT_LEVEL]: "Alert Level",
  [BATTERY_SERVICE]: "Battery Service",
  [BATTERY_LEVEL]: "Battery Level",
  [DEVICE_INFO_SERVICE]: "Device Information",
  [FIRMWARE_REVISION]: "Firmware Revision",
  [HARDWARE_REVISION]: "Hardware Revision",
  [SOFTWARE_REVISION]: "Software Revision",
  [MANUFACTURER_NAME]: "Manufacturer Name",
  [GA_SERVICE]: "Generic Access",
  [GA_DEVICE_NAME]: "Device Name",
};
