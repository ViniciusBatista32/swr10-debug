import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { Subscription } from "react-native-ble-plx";
import {
  CharInfo,
  ServiceInfo,
  connectAndDiscover,
  disconnectDevice,
  getPendingDevice,
  monitorCharacteristic,
  writeCharacteristic,
} from "../src/ble/bleManager";

type LogEntry = {
  id: string;
  time: string;
  charUUID: string;
  hex: string;
};

type WriteModal = {
  serviceUUID: string;
  charUUID: string;
};

function base64ToHex(base64: string): string {
  const binary = atob(base64);
  return Array.from(binary, (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join(" ");
}

function hexToBase64(hex: string): string {
  const bytes = hex.trim().split(/\s+/).map((h) => parseInt(h, 16));
  return btoa(String.fromCharCode(...bytes));
}

function shortUUID(uuid: string): string {
  return uuid.length > 8 ? `${uuid.slice(0, 8)}…` : uuid;
}

export default function DeviceScreen() {
  const device = getPendingDevice();
  const [status, setStatus] = useState<"connecting" | "connected" | "error">("connecting");
  const [errorMsg, setErrorMsg] = useState("");
  const [services, setServices] = useState<ServiceInfo[]>([]);
  const [monitors, setMonitors] = useState<Record<string, boolean>>({});
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [writeModal, setWriteModal] = useState<WriteModal | null>(null);
  const [writeValue, setWriteValue] = useState("");
  const [writing, setWriting] = useState(false);
  const subsRef = useRef<Record<string, Subscription>>({});
  const logScrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    connectAndDiscover()
      .then((s) => {
        setServices(s);
        setStatus("connected");
      })
      .catch((e: Error) => {
        setErrorMsg(e.message ?? String(e));
        setStatus("error");
      });

    return () => {
      Object.values(subsRef.current).forEach((s) => s.remove());
      disconnectDevice();
    };
  }, []);

  const monitorKey = (sUUID: string, cUUID: string) => `${sUUID}::${cUUID}`;

  const toggleMonitor = (serviceUUID: string, charUUID: string) => {
    const key = monitorKey(serviceUUID, charUUID);

    if (subsRef.current[key]) {
      subsRef.current[key].remove();
      delete subsRef.current[key];
      setMonitors((prev) => ({ ...prev, [key]: false }));
      return;
    }

    const sub = monitorCharacteristic(serviceUUID, charUUID, (value) => {
      if (!value) return;
      setLogs((prev) => {
        const next = [
          ...prev,
          {
            id: `${Date.now()}-${Math.random()}`,
            time: new Date().toLocaleTimeString("pt-BR", { hour12: false }),
            charUUID: shortUUID(charUUID),
            hex: base64ToHex(value),
          },
        ].slice(-100);
        return next;
      });
      requestAnimationFrame(() => logScrollRef.current?.scrollToEnd({ animated: false }));
    });

    subsRef.current[key] = sub;
    setMonitors((prev) => ({ ...prev, [key]: true }));
  };

  const handleWrite = async () => {
    if (!writeModal || !writeValue.trim()) return;
    setWriting(true);
    try {
      const base64 = hexToBase64(writeValue);
      await writeCharacteristic(writeModal.serviceUUID, writeModal.charUUID, base64);
      setWriteModal(null);
      setWriteValue("");
    } catch (e: unknown) {
      Alert.alert("Erro ao escrever", e instanceof Error ? e.message : String(e));
    } finally {
      setWriting(false);
    }
  };

  const handleDisconnect = async () => {
    Object.values(subsRef.current).forEach((s) => s.remove());
    subsRef.current = {};
    await disconnectDevice();
    router.back();
  };

  const renderChar = (char: CharInfo, serviceUUID: string) => {
    const key = monitorKey(serviceUUID, char.uuid);
    const isMonitoring = monitors[key] === true;

    return (
      <View key={char.uuid} style={styles.charRow}>
        <Text style={styles.charUUID} numberOfLines={1}>{char.uuid}</Text>
        <View style={styles.charBadges}>
          {char.isReadable && <Text style={[styles.badge, styles.badgeR]}>R</Text>}
          {char.isWritableWithResponse && <Text style={[styles.badge, styles.badgeW]}>W</Text>}
          {char.isNotifiable && <Text style={[styles.badge, styles.badgeN]}>N</Text>}
        </View>
        <View style={styles.charActions}>
          {char.isNotifiable && (
            <Pressable
              style={[styles.actionBtn, isMonitoring && styles.actionBtnActive]}
              onPress={() => toggleMonitor(serviceUUID, char.uuid)}
            >
              <Text style={[styles.actionBtnText, isMonitoring && styles.actionBtnTextActive]}>
                {isMonitoring ? "● Monitor" : "Monitor"}
              </Text>
            </Pressable>
          )}
          {char.isWritableWithResponse && (
            <Pressable
              style={styles.actionBtn}
              onPress={() => {
                setWriteModal({ serviceUUID, charUUID: char.uuid });
                setWriteValue("");
              }}
            >
              <Text style={styles.actionBtnText}>Escrever</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnText}>‹</Text>
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {device?.name ?? "Dispositivo"}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>{device?.id}</Text>
        </View>
        <Pressable onPress={handleDisconnect} style={styles.disconnectBtn}>
          <Text style={styles.disconnectBtnText}>Desconectar</Text>
        </Pressable>
      </View>

      {/* Status bar */}
      <View style={[styles.statusBar, status === "connected" && styles.statusBarConnected, status === "error" && styles.statusBarError]}>
        {status === "connecting" && <ActivityIndicator size="small" color="#3b82f6" style={{ marginRight: 8 }} />}
        <Text style={styles.statusText}>
          {status === "connecting" && "Conectando e descobrindo serviços…"}
          {status === "connected" && `● Conectado  ·  ${services.length} serviço(s)`}
          {status === "error" && `✕ Erro: ${errorMsg}`}
        </Text>
      </View>

      {/* Services */}
      <ScrollView style={styles.servicesList} contentContainerStyle={styles.servicesContent}>
        {services.map((service) => (
          <View key={service.uuid} style={styles.serviceSection}>
            <View style={styles.serviceHeader}>
              {service.isPrimary && <Text style={styles.primaryBadge}>PRIMARY</Text>}
              <Text style={styles.serviceUUID}>{service.uuid}</Text>
            </View>
            {service.characteristics.length === 0 ? (
              <Text style={styles.noChars}>Nenhuma characteristic</Text>
            ) : (
              service.characteristics.map((c) => renderChar(c, service.uuid))
            )}
          </View>
        ))}
      </ScrollView>

      {/* Log panel */}
      {Object.keys(monitors).some((k) => monitors[k]) && (
        <View style={styles.logPanel}>
          <View style={styles.logHeader}>
            <Text style={styles.logTitle}>
              Monitor{logs.length > 0 ? ` · ${logs.length}` : ""}
            </Text>
            <Pressable onPress={() => setLogs([])}>
              <Text style={styles.logClear}>Limpar</Text>
            </Pressable>
          </View>
          <ScrollView
            ref={logScrollRef}
            style={styles.logList}
            contentContainerStyle={styles.logContent}
          >
            {logs.length === 0 ? (
              <Text style={styles.logWaiting}>Aguardando dados…</Text>
            ) : (
              logs.map((item) => (
                <Text key={item.id} style={styles.logEntry}>
                  <Text style={styles.logTime}>{item.time} </Text>
                  <Text style={styles.logChar}>[{item.charUUID}] </Text>
                  <Text style={styles.logHex}>{item.hex}</Text>
                </Text>
              ))
            )}
          </ScrollView>
        </View>
      )}

      {/* Write modal */}
      <Modal visible={!!writeModal} transparent animationType="fade">
        <Pressable style={styles.modalOverlay} onPress={() => setWriteModal(null)}>
          <Pressable style={styles.modalBox} onPress={() => {}}>
            <Text style={styles.modalTitle}>Escrever characteristic</Text>
            <Text style={styles.modalSub} numberOfLines={1}>{writeModal?.charUUID}</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Ex: 01 00 00 00"
              placeholderTextColor="#6b7280"
              value={writeValue}
              onChangeText={setWriteValue}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={styles.modalHint}>Insira bytes em hexadecimal separados por espaço</Text>
            <View style={styles.modalActions}>
              <Pressable style={styles.modalCancel} onPress={() => setWriteModal(null)}>
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.modalConfirm} onPress={handleWrite} disabled={writing}>
                {writing ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.modalConfirmText}>Enviar</Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0f1117",
  },

  // Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 52,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1e2130",
    gap: 8,
  },
  backBtn: {
    width: 36,
    height: 36,
    justifyContent: "center",
    alignItems: "center",
  },
  backBtnText: {
    color: "#3b82f6",
    fontSize: 32,
    lineHeight: 36,
  },
  headerCenter: {
    flex: 1,
  },
  headerTitle: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "700",
  },
  headerSub: {
    color: "#6b7280",
    fontSize: 11,
    marginTop: 1,
  },
  disconnectBtn: {
    backgroundColor: "#dc262622",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "#dc262644",
  },
  disconnectBtnText: {
    color: "#f87171",
    fontSize: 12,
    fontWeight: "600",
  },

  // Status
  statusBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: "#1a1d2e",
    borderBottomWidth: 1,
    borderBottomColor: "#1e2130",
  },
  statusBarConnected: {
    backgroundColor: "#16a34a18",
    borderBottomColor: "#16a34a30",
  },
  statusBarError: {
    backgroundColor: "#dc262618",
    borderBottomColor: "#dc262630",
  },
  statusText: {
    color: "#9ca3af",
    fontSize: 13,
  },

  // Services
  servicesList: {
    flex: 1,
  },
  servicesContent: {
    padding: 14,
    gap: 12,
  },
  serviceSection: {
    backgroundColor: "#1a1d2e",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#252840",
    overflow: "hidden",
  },
  serviceHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#252840",
    backgroundColor: "#12152000",
  },
  primaryBadge: {
    fontSize: 9,
    fontWeight: "700",
    color: "#3b82f6",
    backgroundColor: "#2563eb22",
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: "#2563eb44",
  },
  serviceUUID: {
    color: "#9ca3af",
    fontSize: 12,
    fontFamily: "monospace",
    flex: 1,
  },
  noChars: {
    color: "#4b5563",
    fontSize: 13,
    padding: 12,
  },

  // Characteristics
  charRow: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#1e2233",
    gap: 6,
  },
  charUUID: {
    color: "#d1d5db",
    fontSize: 12,
    fontFamily: "monospace",
  },
  charBadges: {
    flexDirection: "row",
    gap: 4,
  },
  badge: {
    fontSize: 10,
    fontWeight: "700",
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: "hidden",
  },
  badgeR: {
    color: "#34d399",
    backgroundColor: "#10b98120",
    borderWidth: 1,
    borderColor: "#10b98140",
  },
  badgeW: {
    color: "#fbbf24",
    backgroundColor: "#f59e0b20",
    borderWidth: 1,
    borderColor: "#f59e0b40",
  },
  badgeN: {
    color: "#a78bfa",
    backgroundColor: "#7c3aed20",
    borderWidth: 1,
    borderColor: "#7c3aed40",
  },
  charActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 2,
  },
  actionBtn: {
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: "#374151",
    backgroundColor: "#1f2937",
  },
  actionBtnActive: {
    borderColor: "#7c3aed",
    backgroundColor: "#7c3aed22",
  },
  actionBtnText: {
    color: "#9ca3af",
    fontSize: 12,
    fontWeight: "500",
  },
  actionBtnTextActive: {
    color: "#a78bfa",
  },

  // Log panel
  logPanel: {
    height: 190,
    borderTopWidth: 1,
    borderTopColor: "#1e2130",
    backgroundColor: "#0b0d14",
  },
  logHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#1e2130",
  },
  logTitle: {
    color: "#9ca3af",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  logClear: {
    color: "#6b7280",
    fontSize: 12,
  },
  logList: {
    flex: 1,
  },
  logContent: {
    paddingVertical: 4,
  },
  logWaiting: {
    color: "#4b5563",
    fontSize: 11,
    fontFamily: "monospace",
    paddingHorizontal: 14,
    paddingVertical: 6,
    fontStyle: "italic",
  },
  logEntry: {
    fontSize: 11,
    fontFamily: "monospace",
    paddingHorizontal: 14,
    paddingVertical: 2,
  },
  logTime: {
    color: "#6b7280",
  },
  logChar: {
    color: "#a78bfa",
  },
  logHex: {
    color: "#e5e7eb",
  },

  // Write modal
  modalOverlay: {
    flex: 1,
    backgroundColor: "#00000099",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  modalBox: {
    backgroundColor: "#1a1d2e",
    borderRadius: 16,
    padding: 20,
    width: "100%",
    borderWidth: 1,
    borderColor: "#252840",
    gap: 12,
  },
  modalTitle: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "700",
  },
  modalSub: {
    color: "#6b7280",
    fontSize: 11,
    fontFamily: "monospace",
  },
  modalInput: {
    backgroundColor: "#0f1117",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#374151",
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#e5e7eb",
    fontSize: 14,
    fontFamily: "monospace",
  },
  modalHint: {
    color: "#4b5563",
    fontSize: 11,
    marginTop: -4,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  modalCancel: {
    flex: 1,
    backgroundColor: "#1f2937",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#374151",
  },
  modalCancelText: {
    color: "#9ca3af",
    fontWeight: "600",
  },
  modalConfirm: {
    flex: 1,
    backgroundColor: "#2563eb",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  modalConfirmText: {
    color: "#ffffff",
    fontWeight: "600",
  },
});
