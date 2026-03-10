import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { Device } from "react-native-ble-plx";
import { requestPermissions, scanForDevices, setPendingDevice, stopScan } from "../../src/ble/bleManager";

const SCAN_DURATION_MS = 10_000;

export default function HomeScreen() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [scanning, setScanning] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    requestPermissions();
    return () => {
      stopScan();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleScan = () => {
    if (scanning) {
      stopScan();
      setScanning(false);
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }

    setDevices([]);
    setScanning(true);

    scanForDevices((found) => {
      setDevices((prev) => {
        if (prev.some((d) => d.id === found.id)) return prev;
        return [...prev, found];
      });
    });

    timerRef.current = setTimeout(() => {
      stopScan();
      setScanning(false);
    }, SCAN_DURATION_MS);
  };

  const handleDevicePress = (item: Device) => {
    stopScan();
    setScanning(false);
    if (timerRef.current) clearTimeout(timerRef.current);
    setPendingDevice(item);

    const isSWR10 = item.name?.toUpperCase().includes("SWR10");
    router.push(isSWR10 ? "/band" : "/device");
  };

  const renderDevice = ({ item }: { item: Device }) => (
    <Pressable
      style={({ pressed }) => [styles.deviceCard, pressed && styles.deviceCardPressed]}
      onPress={() => handleDevicePress(item)}
    >
      <View style={styles.deviceIcon}>
        <Text style={styles.deviceIconText}>BT</Text>
      </View>
      <View style={styles.deviceInfo}>
        <Text style={styles.deviceName}>{item.name ?? "Dispositivo desconhecido"}</Text>
        <Text style={styles.deviceId}>{item.id}</Text>
      </View>
      <View style={styles.deviceRight}>
        {item.rssi !== null && item.rssi !== undefined && (
          <Text style={styles.rssi}>{item.rssi} dBm</Text>
        )}
        <Text style={styles.chevron}>›</Text>
      </View>
    </Pressable>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>SWR10 Debug</Text>
        <Text style={styles.subtitle}>
          {scanning
            ? `Buscando... ${devices.length} encontrado(s)`
            : devices.length > 0
            ? `${devices.length} dispositivo(s) encontrado(s)`
            : "Nenhum dispositivo encontrado"}
        </Text>
      </View>

      <FlatList
        data={devices}
        keyExtractor={(item) => item.id}
        renderItem={renderDevice}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          !scanning ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>
                Pressione o botão abaixo para iniciar a busca por dispositivos Bluetooth.
              </Text>
            </View>
          ) : null
        }
      />

      <View style={styles.footer}>
        <Pressable
          style={[styles.button, scanning && styles.buttonStop]}
          onPress={handleScan}
        >
          {scanning && <ActivityIndicator color="#fff" style={{ marginRight: 8 }} />}
          <Text style={styles.buttonText}>
            {scanning ? "Parar busca" : "Iniciar busca"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0f1117",
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1e2130",
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: 0.5,
  },
  subtitle: {
    fontSize: 13,
    color: "#6b7280",
    marginTop: 4,
  },
  list: {
    padding: 16,
    gap: 10,
  },
  deviceCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1a1d2e",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#252840",
  },
  deviceCardPressed: {
    backgroundColor: "#1e2240",
    borderColor: "#2563eb55",
  },
  deviceRight: {
    alignItems: "flex-end",
    gap: 2,
  },
  chevron: {
    color: "#374151",
    fontSize: 20,
    lineHeight: 22,
  },
  deviceIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: "#2563eb22",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  deviceIconText: {
    color: "#3b82f6",
    fontWeight: "700",
    fontSize: 12,
  },
  deviceInfo: {
    flex: 1,
  },
  deviceName: {
    fontSize: 15,
    fontWeight: "600",
    color: "#e5e7eb",
  },
  deviceId: {
    fontSize: 11,
    color: "#6b7280",
    marginTop: 2,
  },
  rssi: {
    fontSize: 12,
    color: "#3b82f6",
    fontWeight: "500",
  },
  empty: {
    alignItems: "center",
    paddingHorizontal: 32,
    paddingTop: 60,
  },
  emptyText: {
    color: "#6b7280",
    textAlign: "center",
    fontSize: 14,
    lineHeight: 22,
  },
  footer: {
    padding: 20,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderTopColor: "#1e2130",
  },
  button: {
    backgroundColor: "#2563eb",
    borderRadius: 12,
    paddingVertical: 14,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  buttonStop: {
    backgroundColor: "#dc2626",
  },
  buttonText: {
    color: "#ffffff",
    fontWeight: "600",
    fontSize: 16,
  },
});
