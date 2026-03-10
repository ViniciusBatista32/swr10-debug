import { DeviceEventEmitter, EmitterSubscription, NativeModules, PermissionsAndroid, Platform } from "react-native";

const { SWR10NotificationModule } = NativeModules;

export type PhoneNotification = {
  app: string;
  title?: string;
  text?: string;
  time?: string;
  removed?: boolean;
};

export type CallState = "ringing" | "offhook" | "idle";

export type NotificationPermissionStatus = "authorized" | "denied" | "unknown";

export async function checkNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (!SWR10NotificationModule) return "unknown";
  return SWR10NotificationModule.getPermissionStatus();
}

export function openNotificationPermissionSettings(): void {
  SWR10NotificationModule?.requestPermission();
}

export function subscribeToNotifications(
  handler: (notif: PhoneNotification) => void
): EmitterSubscription {
  return DeviceEventEmitter.addListener("SWR10Notification", (payload: string) => {
    try {
      const parsed: PhoneNotification = JSON.parse(payload);
      handler(parsed);
    } catch {
      // ignore malformed payloads
    }
  });
}

// ─── Call state ──────────────────────────────────────────────────────────────

export async function requestPhoneStatePermission(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  const granted = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
    {
      title: "Permissão de chamadas",
      message: "O app precisa acessar o estado de chamadas para vibrar a pulseira.",
      buttonPositive: "Permitir",
      buttonNegative: "Negar",
    }
  );
  return granted === PermissionsAndroid.RESULTS.GRANTED;
}

export function startCallMonitor(): void {
  SWR10NotificationModule?.startCallMonitor();
}

export function stopCallMonitor(): void {
  SWR10NotificationModule?.stopCallMonitor();
}

export function subscribeToCallState(
  handler: (state: CallState) => void
): EmitterSubscription {
  return DeviceEventEmitter.addListener("SWR10CallState", (state: string) => {
    handler(state as CallState);
  });
}
