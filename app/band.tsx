import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { Subscription } from "react-native-ble-plx";
import {
  connectAndDiscover,
  disconnectDevice,
  getPendingDevice,
} from "../src/ble/bleManager";
import {
  ALARM_IDS,
  BandMode,
  bandModeLabel,
  type AccelData,
  type AlarmConfig,
  type AlarmDays,
  type BandEvent,
  type NightModeConfig,
} from "../src/ble/swr10/protocol";
import {
  type DeviceInfo,
  readAllDeviceInfo,
  readAlarms,
  readBatteryLevel,
  readMode,
  readNightMode,
  sendVibration,
  sendCallVibration,
  sendNotificationClear,
  setLinkLossAlert,
  setMode,
  syncTime,
  writeAlarms,
  writeNightMode,
  monitorEvents,
  monitorAccel,
  monitorDebug,
} from "../src/ble/swr10/band";
import {
  type PhoneNotification,
  type CallState,
  checkNotificationPermission,
  openNotificationPermissionSettings,
  subscribeToNotifications,
  requestPhoneStatePermission,
  startCallMonitor,
  stopCallMonitor,
  subscribeToCallState,
} from "../src/notifications";

type Status = "connecting" | "loading" | "ready" | "error";

type EventLog = { id: string; time: string; type: string; event: string };

export default function BandScreen() {
  const device = getPendingDevice();
  const [status, setStatus] = useState<Status>("connecting");
  const [errorMsg, setErrorMsg] = useState("");
  const [info, setInfo] = useState<DeviceInfo | null>(null);

  const [currentMode, setCurrentMode] = useState<BandMode>(BandMode.DAY);
  const [battery, setBattery] = useState<number | null>(null);
  const [uptimeSeconds, setUptimeSeconds] = useState<number | null>(null);

  const [eventsOn, setEventsOn] = useState(false);
  const [eventLog, setEventLog] = useState<EventLog[]>([]);

  const [accelOn, setAccelOn] = useState(false);
  const [accelData, setAccelData] = useState<AccelData | null>(null);

  const [debugOn, setDebugOn] = useState(false);

  type AlarmSlot = { config: AlarmConfig; enabled: boolean };

  const createDefaultSlot = (alarmId: number): AlarmSlot => ({
    config: { alarmId, hour: 7, minute: 0, smartWindow: 10, days: { monday: true, tuesday: true, wednesday: true, thursday: true, friday: true } },
    enabled: true,
  });

  const [alarmSlots, setAlarmSlots] = useState<AlarmSlot[]>([createDefaultSlot(ALARM_IDS[0])]);
  const [editingIdx, setEditingIdx] = useState<number | null>(0);
  const [alarmLoading, setAlarmLoading] = useState(false);
  const [alarmLogs, setAlarmLogs] = useState<{ id: string; time: string; text: string }[]>([]);

  const [nightMode, setNightMode] = useState<NightModeConfig>({
    startHour: 23, startMinute: 0, endHour: 7, endMinute: 0, enabled: true,
  });
  const [nightLoading, setNightLoading] = useState(false);
  const [nightLog, setNightLog] = useState("");

  // ─── Call Vibration ──────────────────────────────────────────────────────
  const [callVibEnabled, setCallVibEnabled] = useState(false);
  const [callState, setCallState] = useState<CallState>("idle");

  // ─── Link Loss ────────────────────────────────────────────────────────────
  const [linkLossEnabled, setLinkLossEnabled] = useState(false);
  const [linkLossLoading, setLinkLossLoading] = useState(false);

  // ─── Phone Notifications ──────────────────────────────────────────────────
  type NotifLog = { id: string; time: string; app: string; title: string; text: string; removed: boolean };
  const [notifEnabled, setNotifEnabled] = useState(false);
  const [notifPermission, setNotifPermission] = useState<"authorized" | "denied" | "unknown">("unknown");
  const [allowedApps, setAllowedApps] = useState<Set<string>>(new Set());
  const allowedAppsRef = useRef<Set<string>>(new Set());
  const [seenApps, setSeenApps] = useState<string[]>([]);
  const [notifLog, setNotifLog] = useState<NotifLog[]>([]);
  const [activeNotifCount, setActiveNotifCount] = useState(0);
  const notifLogScrollRef = useRef<ScrollView>(null);

  const subsRef = useRef<Subscription[]>([]);
  const logScrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        await connectAndDiscover();
        if (!mounted) return;
        setStatus("loading");

        await syncTime();
        const data = await readAllDeviceInfo();
        if (!mounted) return;

        setInfo(data);
        setCurrentMode(data.mode);
        setBattery(data.batteryLevel);
        setUptimeSeconds(data.uptime.seconds);
        setStatus("ready");
      } catch (e: unknown) {
        if (!mounted) return;
        setErrorMsg(e instanceof Error ? e.message : String(e));
        setStatus("error");
      }
    })();

    return () => {
      mounted = false;
      subsRef.current.forEach((s) => s.remove());
      disconnectDevice();
    };
  }, []);

  const handleDisconnect = async () => {
    subsRef.current.forEach((s) => s.remove());
    subsRef.current = [];
    await disconnectDevice();
    router.back();
  };

  const handleRefreshBattery = async () => {
    try {
      setBattery(await readBatteryLevel());
    } catch {
      Alert.alert("Erro", "Falha ao ler bateria");
    }
  };

  const handleSyncTime = async () => {
    try {
      await syncTime();
      Alert.alert("Sucesso", "Hora sincronizada com o dispositivo");
    } catch {
      Alert.alert("Erro", "Falha ao sincronizar hora");
    }
  };

  const handleSetMode = async (mode: BandMode) => {
    try {
      await setMode(mode);
      setCurrentMode(mode);
    } catch {
      Alert.alert("Erro", "Falha ao alterar modo");
    }
  };

  const handleRefreshMode = async () => {
    try {
      setCurrentMode(await readMode());
    } catch {
      Alert.alert("Erro", "Falha ao ler modo");
    }
  };

  const addAlarmLog = (text: string) => {
    const entry = {
      id: `${Date.now()}-${Math.random()}`,
      time: new Date().toLocaleTimeString("pt-BR", { hour12: false }),
      text,
    };
    setAlarmLogs((prev) => [...prev, entry].slice(-30));
  };

  const handleReadAlarms = async () => {
    try {
      setAlarmLoading(true);
      addAlarmLog("Lendo alarmes...");
      const { configs, rawHex } = await readAlarms();
      addAlarmLog(`Raw: [${rawHex}]`);
      if (configs.length === 0) {
        setAlarmSlots([]);
        setEditingIdx(null);
        addAlarmLog("Nenhum alarme ativo na pulseira");
      } else {
        const slots: AlarmSlot[] = configs.map((c) => ({ config: c, enabled: true }));
        setAlarmSlots(slots);
        setEditingIdx(0);
        for (const c of configs) {
          const h = String(c.hour).padStart(2, "0");
          const m = String(c.minute).padStart(2, "0");
          addAlarmLog(`ID ${c.alarmId.toString(16).padStart(2, "0")}: ${h}:${m} sw=${c.smartWindow}min`);
        }
      }
    } catch (e) {
      addAlarmLog(`Erro ao ler: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setAlarmLoading(false);
    }
  };

  const handleWriteAlarms = async () => {
    try {
      setAlarmLoading(true);
      const active = alarmSlots.filter((s) => s.enabled).map((s) => s.config);
      addAlarmLog(`Enviando ${active.length} alarme(s)...`);
      const log = await writeAlarms(active);
      addAlarmLog(`Enviado:    [${log.sentHex}]`);
      addAlarmLog(`Confirmado: [${log.confirmedHex}] (${log.confirmed.length} alarme(s))`);
    } catch (e) {
      addAlarmLog(`Erro ao enviar: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setAlarmLoading(false);
    }
  };

  const addAlarmSlot = () => {
    const usedIds = new Set(alarmSlots.map((s) => s.config.alarmId));
    const nextId = ALARM_IDS.find((id) => !usedIds.has(id));
    if (nextId === undefined) return;
    setAlarmSlots((prev) => [...prev, createDefaultSlot(nextId)]);
    setEditingIdx(alarmSlots.length);
  };

  const removeAlarmSlot = (idx: number) => {
    setAlarmSlots((prev) => prev.filter((_, i) => i !== idx));
    setEditingIdx((prev) => {
      if (prev === null) return null;
      if (prev === idx) return alarmSlots.length <= 1 ? null : Math.max(0, idx - 1);
      if (prev > idx) return prev - 1;
      return prev;
    });
  };

  const toggleSlotEnabled = (idx: number) => {
    setAlarmSlots((prev) => prev.map((s, i) => i === idx ? { ...s, enabled: !s.enabled } : s));
  };

  const updateEditingSlot = (updater: (c: AlarmConfig) => AlarmConfig) => {
    if (editingIdx === null) return;
    setAlarmSlots((prev) =>
      prev.map((s, i) => i === editingIdx ? { ...s, config: updater(s.config) } : s)
    );
  };

  const toggleAlarmDay = (day: keyof AlarmDays) => {
    updateEditingSlot((c) => ({ ...c, days: { ...c.days, [day]: !c.days[day] } }));
  };

  const adjustAlarmHour = (delta: number) => {
    updateEditingSlot((c) => ({ ...c, hour: (c.hour + delta + 24) % 24 }));
  };

  const adjustAlarmMinute = (delta: number) => {
    updateEditingSlot((c) => ({ ...c, minute: (c.minute + delta + 60) % 60 }));
  };

  const adjustSmartWindow = (delta: number) => {
    updateEditingSlot((c) => ({ ...c, smartWindow: Math.max(5, Math.min(60, c.smartWindow + delta)) }));
  };

  const formatDaysSummary = (days: AlarmDays): string => {
    const map: [keyof AlarmDays, string][] = [
      ["sunday", "Dom"], ["monday", "Seg"], ["tuesday", "Ter"], ["wednesday", "Qua"],
      ["thursday", "Qui"], ["friday", "Sex"], ["saturday", "Sáb"],
    ];
    const active = map.filter(([d]) => days[d]).map(([, l]) => l);
    if (active.length === 0) return "Nenhum dia";
    if (active.length === 7) return "Todos os dias";
    return active.join(", ");
  };

  const handleReadNightMode = async () => {
    try {
      setNightLoading(true);
      const { config, rawHex } = await readNightMode();
      setNightMode(config);
      const s = `${String(config.startHour).padStart(2, "0")}:${String(config.startMinute).padStart(2, "0")}`;
      const e = `${String(config.endHour).padStart(2, "0")}:${String(config.endMinute).padStart(2, "0")}`;
      setNightLog(`Lido: [${rawHex}] → ${s}–${e} ${config.enabled ? "ON" : "OFF"}`);
    } catch (err) {
      setNightLog(`Erro: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setNightLoading(false);
    }
  };

  const handleWriteNightMode = async () => {
    try {
      setNightLoading(true);
      const hex = await writeNightMode(nightMode);
      const s = `${String(nightMode.startHour).padStart(2, "0")}:${String(nightMode.startMinute).padStart(2, "0")}`;
      const e = `${String(nightMode.endHour).padStart(2, "0")}:${String(nightMode.endMinute).padStart(2, "0")}`;
      setNightLog(`Enviado: [${hex}] → ${s}–${e} ${nightMode.enabled ? "ON" : "OFF"}`);
    } catch (err) {
      setNightLog(`Erro: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setNightLoading(false);
    }
  };

  const adjustNight = (field: "startHour" | "startMinute" | "endHour" | "endMinute", delta: number) => {
    setNightMode((prev) => {
      const max = field.includes("Hour") ? 24 : 60;
      return { ...prev, [field]: (prev[field] + delta + max) % max };
    });
  };

  // ─── Call vibration handlers ──────────────────────────────────────────────

  const handleCallVibToggle = async () => {
    if (callVibEnabled) {
      stopCallMonitor();
      subsRef.current = subsRef.current.filter((s) => {
        if ((s as any).__swr10_type === "call") {
          s.remove();
          return false;
        }
        return true;
      });
      setCallVibEnabled(false);
      setCallState("idle");
      return;
    }

    const granted = await requestPhoneStatePermission();
    if (!granted) {
      Alert.alert("Permissão negada", "Não é possível detectar chamadas sem a permissão.");
      return;
    }

    const sub = subscribeToCallState(async (state) => {
      setCallState(state);
      if (state === "ringing") {
        try {
          await sendCallVibration();
        } catch {
          // band not connected
        }
      } else if (state === "offhook" || state === "idle") {
        try {
          await sendNotificationClear();
        } catch {
          // band not connected
        }
      }
    });
    (sub as any).__swr10_type = "call";
    subsRef.current.push(sub);

    startCallMonitor();
    setCallVibEnabled(true);
  };

  // ─── Link Loss handlers ───────────────────────────────────────────────────

  const handleLinkLossToggle = async (enable: boolean) => {
    try {
      setLinkLossLoading(true);
      await setLinkLossAlert(enable);
      setLinkLossEnabled(enable);
    } catch {
      Alert.alert("Erro", `Falha ao ${enable ? "ativar" : "desativar"} Link Loss`);
    } finally {
      setLinkLossLoading(false);
    }
  };

  // ─── Notification handlers ────────────────────────────────────────────────

  const handleIncomingNotification = async (notif: PhoneNotification) => {
    const app = notif.app ?? "unknown";

    setSeenApps((prev) => (prev.includes(app) ? prev : [...prev, app]));

    if (!allowedAppsRef.current.has(app)) return;

    const entry: NotifLog = {
      id: `${Date.now()}-${Math.random()}`,
      time: new Date().toLocaleTimeString("pt-BR", { hour12: false }),
      app,
      title: notif.title ?? "",
      text: notif.text ?? "",
      removed: !!notif.removed,
    };

    if (notif.removed) {
      setActiveNotifCount((prev) => {
        const next = Math.max(0, prev - 1);
        if (next === 0) {
          sendNotificationClear().catch(() => {});
        }
        return next;
      });
    } else {
      setActiveNotifCount((prev) => prev + 1);
      try {
        await sendVibration(1);
      } catch {
        // vibration failed silently
      }
    }

    setNotifLog((prev) => [...prev, entry].slice(-60));
    requestAnimationFrame(() => notifLogScrollRef.current?.scrollToEnd({ animated: false }));
  };

  const handleNotifToggle = async () => {
    if (notifEnabled) {
      subsRef.current = subsRef.current.filter((s) => {
        if ((s as any).__swr10_type === "notif") {
          s.remove();
          return false;
        }
        return true;
      });
      setNotifEnabled(false);
      setActiveNotifCount(0);
      return;
    }

    const status = await checkNotificationPermission();
    setNotifPermission(status);

    if (status !== "authorized") {
      Alert.alert(
        "Permissão necessária",
        "O app precisa de acesso às notificações. Você será redirecionado para as configurações.",
        [
          { text: "Cancelar", style: "cancel" },
          { text: "Abrir configurações", onPress: openNotificationPermissionSettings },
        ]
      );
      return;
    }

    const sub = subscribeToNotifications(handleIncomingNotification);
    (sub as any).__swr10_type = "notif";
    subsRef.current.push(sub);
    setNotifEnabled(true);
  };

  const handleManualClear = async () => {
    try {
      await sendNotificationClear();
      setActiveNotifCount(0);
    } catch {
      Alert.alert("Erro", "Falha ao enviar limpeza de notificação");
    }
  };

  const toggleAllowedApp = (app: string) => {
    setAllowedApps((prev) => {
      const next = new Set(prev);
      if (next.has(app)) {
        next.delete(app);
      } else {
        next.add(app);
      }
      allowedAppsRef.current = next;
      return next;
    });
  };

  const toggleEvents = () => {
    if (eventsOn) {
      subsRef.current = subsRef.current.filter((s) => {
        if ((s as any).__swr10_type === "events") {
          s.remove();
          return false;
        }
        return true;
      });
      setEventsOn(false);
      return;
    }

    const sub = monitorEvents((ev: BandEvent) => {
      setEventLog((prev) => {
        const next = [
          ...prev,
          {
            id: `${Date.now()}-${Math.random()}`,
            time: new Date().toLocaleTimeString("pt-BR", { hour12: false }),
            type: ev.type,
            event: ev.event,
          },
        ].slice(-50);
        return next;
      });
      requestAnimationFrame(() => logScrollRef.current?.scrollToEnd({ animated: false }));
    });
    (sub as any).__swr10_type = "events";
    subsRef.current.push(sub);
    setEventsOn(true);
  };

  const toggleAccel = () => {
    if (accelOn) {
      subsRef.current = subsRef.current.filter((s) => {
        if ((s as any).__swr10_type === "accel") {
          s.remove();
          return false;
        }
        return true;
      });
      setAccelOn(false);
      setAccelData(null);
      return;
    }

    const sub = monitorAccel((data: AccelData) => {
      setAccelData(data);
    });
    (sub as any).__swr10_type = "accel";
    subsRef.current.push(sub);
    setAccelOn(true);
  };

  const toggleDebug = () => {
    if (debugOn) {
      subsRef.current = subsRef.current.filter((s) => {
        if ((s as any).__swr10_type === "debug") {
          s.remove();
          return false;
        }
        return true;
      });
      setDebugOn(false);
      return;
    }

    const sub = monitorDebug((seconds: number) => {
      setUptimeSeconds(seconds);
    });
    (sub as any).__swr10_type = "debug";
    subsRef.current.push(sub);
    setDebugOn(true);
  };

  const formatUptime = (s: number) => {
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m ${sec}s`;
    return `${m}m ${sec}s`;
  };

  if (status === "connecting" || status === "loading") {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#3b82f6" />
        <Text style={styles.centerText}>
          {status === "connecting" ? "Conectando..." : "Lendo dados da pulseira..."}
        </Text>
      </View>
    );
  }

  if (status === "error") {
    return (
      <View style={styles.center}>
        <Text style={styles.errorIcon}>!</Text>
        <Text style={styles.centerText}>Erro: {errorMsg}</Text>
        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backButtonText}>Voltar</Text>
        </Pressable>
      </View>
    );
  }

  const modes = [BandMode.DAY, BandMode.NIGHT, BandMode.MEDIA] as const;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.headerBack}>
          <Text style={styles.headerBackText}>‹</Text>
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{info?.deviceName ?? device?.name ?? "SWR10"}</Text>
          <Text style={styles.headerSub}>{device?.id}</Text>
        </View>
        <Pressable onPress={handleDisconnect} style={styles.disconnectBtn}>
          <Text style={styles.disconnectText}>Desconectar</Text>
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {/* Battery + Uptime row */}
        <View style={styles.row}>
          <Pressable style={styles.statCard} onPress={handleRefreshBattery}>
            <Text style={styles.statLabel}>Bateria</Text>
            <Text style={[styles.statValue, battery !== null && battery <= 20 && styles.statDanger]}>
              {battery !== null ? `${battery}%` : "—"}
            </Text>
          </Pressable>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Uptime</Text>
            <Text style={styles.statValue}>
              {uptimeSeconds !== null ? formatUptime(uptimeSeconds) : "—"}
            </Text>
          </View>
        </View>

        {/* Mode section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Modo</Text>
            <Pressable onPress={handleRefreshMode}>
              <Text style={styles.refreshBtn}>Atualizar</Text>
            </Pressable>
          </View>
          <View style={styles.modeRow}>
            {modes.map((m) => (
              <Pressable
                key={m}
                style={[styles.modeBtn, currentMode === m && styles.modeBtnActive]}
                onPress={() => handleSetMode(m)}
              >
                <Text style={[styles.modeBtnText, currentMode === m && styles.modeBtnTextActive]}>
                  {bandModeLabel(m)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Time section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Hora</Text>
          </View>
          <View style={styles.timeContent}>
            <View style={{ flex: 1 }}>
              <Text style={styles.infoLabel}>Hora no dispositivo</Text>
              <Text style={styles.infoValue}>
                {info?.currentTime.date.toLocaleString("pt-BR") ?? "—"}
              </Text>
              <Text style={styles.infoDelta}>
                Delta: {info ? `${info.currentTime.deltaMs > 0 ? "+" : ""}${Math.round(info.currentTime.deltaMs / 1000)}s` : "—"}
              </Text>
            </View>
            <Pressable style={styles.syncBtn} onPress={handleSyncTime}>
              <Text style={styles.syncBtnText}>Sincronizar</Text>
            </Pressable>
          </View>
        </View>

        {/* Alarm section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Alarmes ({alarmSlots.filter((s) => s.enabled).length}/{alarmSlots.length})</Text>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <Pressable onPress={handleReadAlarms} disabled={alarmLoading}>
                <Text style={styles.refreshBtn}>Ler</Text>
              </Pressable>
              <Pressable onPress={handleWriteAlarms} disabled={alarmLoading}>
                <Text style={[styles.refreshBtn, { color: "#34d399" }]}>Enviar</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.alarmContent}>
            {alarmSlots.map((slot, idx) => {
              const c = slot.config;
              const selected = editingIdx === idx;
              return (
                <Pressable
                  key={`${c.alarmId}-${idx}`}
                  style={[styles.alarmSlotCard, selected && styles.alarmSlotCardSelected, !slot.enabled && styles.alarmSlotCardDisabled]}
                  onPress={() => setEditingIdx(idx)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.alarmSlotId, !slot.enabled && { opacity: 0.4 }]}>
                      #{ALARM_IDS.indexOf(c.alarmId) + 1} (0x{c.alarmId.toString(16).padStart(2, "0")})
                    </Text>
                    <Text style={[styles.alarmSlotTime, !slot.enabled && { opacity: 0.4 }]}>
                      {String(c.hour).padStart(2, "0")}:{String(c.minute).padStart(2, "0")}
                    </Text>
                    <Text style={[styles.alarmSlotDays, !slot.enabled && { opacity: 0.4 }]}>
                      {formatDaysSummary(c.days)} · sw {c.smartWindow}min
                    </Text>
                  </View>
                  <Pressable
                    style={[styles.alarmToggleBtn, slot.enabled && styles.alarmToggleBtnOn]}
                    onPress={() => toggleSlotEnabled(idx)}
                  >
                    <Text style={[styles.alarmToggleText, slot.enabled && styles.alarmToggleTextOn]}>
                      {slot.enabled ? "ON" : "OFF"}
                    </Text>
                  </Pressable>
                </Pressable>
              );
            })}

            {alarmSlots.length < 5 && (
              <Pressable style={styles.addAlarmBtn} onPress={addAlarmSlot}>
                <Text style={styles.addAlarmText}>+ Adicionar alarme</Text>
              </Pressable>
            )}

            {alarmSlots.length === 0 && (
              <Text style={styles.alarmEmpty}>Nenhum alarme configurado</Text>
            )}

            {editingIdx !== null && alarmSlots[editingIdx] && (
              <View style={styles.alarmEditor}>
                <View style={styles.alarmEditorHeader}>
                  <Text style={styles.alarmEditorTitle}>
                    Alarme #{ALARM_IDS.indexOf(alarmSlots[editingIdx].config.alarmId) + 1}
                  </Text>
                  <Pressable onPress={() => removeAlarmSlot(editingIdx)}>
                    <Text style={styles.removeAlarmText}>Remover</Text>
                  </Pressable>
                </View>

                <View style={styles.alarmTimeRow}>
                  <View style={styles.alarmTimeUnit}>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustAlarmHour(1)}>
                      <Text style={styles.alarmArrowText}>▲</Text>
                    </Pressable>
                    <Text style={styles.alarmTimeValue}>
                      {String(alarmSlots[editingIdx].config.hour).padStart(2, "0")}
                    </Text>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustAlarmHour(-1)}>
                      <Text style={styles.alarmArrowText}>▼</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.alarmTimeSep}>:</Text>
                  <View style={styles.alarmTimeUnit}>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustAlarmMinute(1)}>
                      <Text style={styles.alarmArrowText}>▲</Text>
                    </Pressable>
                    <Text style={styles.alarmTimeValue}>
                      {String(alarmSlots[editingIdx].config.minute).padStart(2, "0")}
                    </Text>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustAlarmMinute(-1)}>
                      <Text style={styles.alarmArrowText}>▼</Text>
                    </Pressable>
                  </View>
                </View>

                <View style={styles.alarmDaysRow}>
                  {(
                    [
                      ["sunday", "D"],
                      ["monday", "S"],
                      ["tuesday", "T"],
                      ["wednesday", "Q"],
                      ["thursday", "Q"],
                      ["friday", "S"],
                      ["saturday", "S"],
                    ] as [keyof AlarmDays, string][]
                  ).map(([day, label]) => {
                    const active = alarmSlots[editingIdx].config.days[day];
                    return (
                      <Pressable
                        key={day}
                        style={[styles.alarmDayBtn, active && styles.alarmDayBtnActive]}
                        onPress={() => toggleAlarmDay(day)}
                      >
                        <Text style={[styles.alarmDayText, active && styles.alarmDayTextActive]}>
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.alarmSmartRow}>
                  <Text style={styles.infoLabel}>Smart Window</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Pressable style={styles.alarmSmartBtn} onPress={() => adjustSmartWindow(-5)}>
                      <Text style={styles.alarmSmartBtnText}>−</Text>
                    </Pressable>
                    <Text style={styles.alarmSmartValue}>{alarmSlots[editingIdx].config.smartWindow} min</Text>
                    <Pressable style={styles.alarmSmartBtn} onPress={() => adjustSmartWindow(5)}>
                      <Text style={styles.alarmSmartBtnText}>+</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            )}
          </View>

          {alarmLogs.length > 0 && (
            <View style={styles.alarmLogArea}>
              <View style={styles.alarmLogHeader}>
                <Text style={styles.alarmLogTitle}>Log</Text>
                <Pressable onPress={() => setAlarmLogs([])}>
                  <Text style={styles.refreshBtn}>Limpar</Text>
                </Pressable>
              </View>
              <ScrollView style={styles.alarmLogScroll} nestedScrollEnabled>
                {alarmLogs.map((l) => (
                  <View key={l.id} style={styles.alarmLogEntry}>
                    <Text style={styles.alarmLogTime}>{l.time}</Text>
                    <Text style={styles.alarmLogText}>{l.text}</Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}
        </View>

        {/* Night Mode section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Auto Night Mode</Text>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <Pressable onPress={handleReadNightMode} disabled={nightLoading}>
                <Text style={styles.refreshBtn}>Ler</Text>
              </Pressable>
              <Pressable onPress={handleWriteNightMode} disabled={nightLoading}>
                <Text style={[styles.refreshBtn, { color: "#34d399" }]}>Enviar</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.nightContent}>
            {/* Enabled toggle */}
            <Pressable
              style={[styles.nightEnabledBtn, nightMode.enabled && styles.nightEnabledBtnActive]}
              onPress={() => setNightMode((p) => ({ ...p, enabled: !p.enabled }))}
            >
              <Text style={[styles.nightEnabledText, nightMode.enabled && styles.nightEnabledTextActive]}>
                {nightMode.enabled ? "Ativado" : "Desativado"}
              </Text>
            </Pressable>

            {/* Start / End time */}
            <View style={styles.nightTimesRow}>
              <View style={{ alignItems: "center", gap: 4 }}>
                <Text style={styles.nightTimeLabel}>Início</Text>
                <View style={styles.alarmTimeRow}>
                  <View style={styles.alarmTimeUnit}>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustNight("startHour", 1)}>
                      <Text style={styles.alarmArrowText}>▲</Text>
                    </Pressable>
                    <Text style={styles.nightTimeValue}>{String(nightMode.startHour).padStart(2, "0")}</Text>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustNight("startHour", -1)}>
                      <Text style={styles.alarmArrowText}>▼</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.alarmTimeSep}>:</Text>
                  <View style={styles.alarmTimeUnit}>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustNight("startMinute", 1)}>
                      <Text style={styles.alarmArrowText}>▲</Text>
                    </Pressable>
                    <Text style={styles.nightTimeValue}>{String(nightMode.startMinute).padStart(2, "0")}</Text>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustNight("startMinute", -1)}>
                      <Text style={styles.alarmArrowText}>▼</Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              <Text style={styles.nightTimeSeparator}>→</Text>

              <View style={{ alignItems: "center", gap: 4 }}>
                <Text style={styles.nightTimeLabel}>Fim</Text>
                <View style={styles.alarmTimeRow}>
                  <View style={styles.alarmTimeUnit}>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustNight("endHour", 1)}>
                      <Text style={styles.alarmArrowText}>▲</Text>
                    </Pressable>
                    <Text style={styles.nightTimeValue}>{String(nightMode.endHour).padStart(2, "0")}</Text>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustNight("endHour", -1)}>
                      <Text style={styles.alarmArrowText}>▼</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.alarmTimeSep}>:</Text>
                  <View style={styles.alarmTimeUnit}>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustNight("endMinute", 1)}>
                      <Text style={styles.alarmArrowText}>▲</Text>
                    </Pressable>
                    <Text style={styles.nightTimeValue}>{String(nightMode.endMinute).padStart(2, "0")}</Text>
                    <Pressable style={styles.alarmArrowBtn} onPress={() => adjustNight("endMinute", -1)}>
                      <Text style={styles.alarmArrowText}>▼</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            </View>

            {nightLog !== "" && (
              <Text style={styles.nightLogText}>{nightLog}</Text>
            )}
          </View>
        </View>

        {/* Link Loss section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Link Loss (0x1803)</Text>
          </View>
          <View style={styles.linkLossContent}>
            <View style={{ flex: 1 }}>
              <Text style={styles.infoLabel}>Alert Level</Text>
              <Text style={[styles.infoValue, { color: linkLossEnabled ? "#34d399" : "#6b7280" }]}>
                {linkLossEnabled ? "High Alert (0x02)" : "No Alert (0x00)"}
              </Text>
            </View>
            <View style={styles.linkLossBtns}>
              <Pressable
                style={[styles.linkLossBtn, linkLossEnabled && styles.linkLossBtnActive, linkLossLoading && styles.linkLossBtnDisabled]}
                disabled={linkLossLoading}
                onPress={() => handleLinkLossToggle(true)}
              >
                <Text style={[styles.linkLossBtnText, linkLossEnabled && styles.linkLossBtnTextActive]}>
                  Ativar
                </Text>
              </Pressable>
              <Pressable
                style={[styles.linkLossBtn, !linkLossEnabled && styles.linkLossBtnOff, linkLossLoading && styles.linkLossBtnDisabled]}
                disabled={linkLossLoading}
                onPress={() => handleLinkLossToggle(false)}
              >
                <Text style={[styles.linkLossBtnText, !linkLossEnabled && styles.linkLossBtnTextOff]}>
                  Desativar
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* Call Vibration section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Chamadas</Text>
            <Pressable onPress={handleCallVibToggle}>
              <Text style={[styles.toggleBtn, callVibEnabled && styles.toggleBtnActive]}>
                {callVibEnabled ? "● Ativo" : "Ativar"}
              </Text>
            </Pressable>
          </View>
          <View style={styles.callContent}>
            <View style={{ flex: 1 }}>
              <Text style={styles.infoLabel}>
                Quando detectar chamada, a pulseira vibra no modo chamada.
              </Text>
              {callVibEnabled && (
                <View style={styles.callStateRow}>
                  <View style={[styles.callStateDot, callState === "ringing" && styles.callStateDotRinging]} />
                  <Text style={[styles.callStateText, callState === "ringing" && styles.callStateTextRinging]}>
                    {callState === "ringing" ? "Chamando..." : callState === "offhook" ? "Em ligação" : "Aguardando"}
                  </Text>
                </View>
              )}
            </View>
            <Pressable
              style={styles.callTestBtn}
              onPress={async () => {
                try {
                  await sendCallVibration();
                } catch {
                  Alert.alert("Erro", "Falha ao enviar vibração de chamada");
                }
              }}
            >
              <Text style={styles.callTestBtnText}>Testar</Text>
            </Pressable>
          </View>
        </View>

        {/* Notifications section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Notificações</Text>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              {notifEnabled && activeNotifCount > 0 && (
                <Text style={styles.notifCountBadge}>{activeNotifCount}</Text>
              )}
              <Pressable onPress={handleNotifToggle}>
                <Text style={[styles.toggleBtn, notifEnabled && styles.toggleBtnActive]}>
                  {notifEnabled ? "● Ativo" : "Ativar"}
                </Text>
              </Pressable>
            </View>
          </View>

          {notifPermission === "denied" && !notifEnabled && (
            <Pressable style={styles.notifPermBanner} onPress={openNotificationPermissionSettings}>
              <Text style={styles.notifPermBannerText}>
                Acesso às notificações negado — toque para abrir configurações
              </Text>
            </Pressable>
          )}

          <View style={styles.notifContent}>
            {/* App filter */}
            <View style={styles.notifAppsHeader}>
              <Text style={styles.notifAppsTitle}>Apps monitorados</Text>
              {notifEnabled && (
                <Text style={styles.notifAppsHint}>Apps vistos aparecerão abaixo</Text>
              )}
            </View>

            {seenApps.length === 0 ? (
              <Text style={styles.notifAppsEmpty}>
                {notifEnabled ? "Aguardando notificações..." : "Nenhum app visto ainda"}
              </Text>
            ) : (
              <View style={styles.notifAppsList}>
                {seenApps.map((app) => {
                  const isAllowed = allowedApps.has(app);
                  return (
                    <Pressable
                      key={app}
                      style={[styles.notifAppChip, isAllowed && styles.notifAppChipActive]}
                      onPress={() => toggleAllowedApp(app)}
                    >
                      <Text style={[styles.notifAppChipText, isAllowed && styles.notifAppChipTextActive]}>
                        {app.split(".").slice(-1)[0]}
                      </Text>
                      <Text style={[styles.notifAppChipPkg, isAllowed && styles.notifAppChipPkgActive]} numberOfLines={1}>
                        {app}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* Clear button */}
            <Pressable style={styles.notifClearBtn} onPress={handleManualClear}>
              <Text style={styles.notifClearBtnText}>Limpar Notificações na Pulseira</Text>
            </Pressable>
          </View>

          {/* Notification log */}
          {notifLog.length > 0 && (
            <View style={styles.notifLogArea}>
              <View style={styles.notifLogHeader}>
                <Text style={styles.notifLogTitle}>Log</Text>
                <Pressable onPress={() => { setNotifLog([]); setActiveNotifCount(0); }}>
                  <Text style={styles.refreshBtn}>Limpar</Text>
                </Pressable>
              </View>
              <ScrollView ref={notifLogScrollRef} style={styles.notifLogScroll} nestedScrollEnabled>
                {notifLog.map((n) => (
                  <View key={n.id} style={styles.notifLogEntry}>
                    <Text style={styles.notifLogTime}>{n.time}</Text>
                    <View style={[styles.notifLogBadge, n.removed && styles.notifLogBadgeRemoved]}>
                      <Text style={styles.notifLogBadgeText}>{n.removed ? "REM" : "NEW"}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.notifLogApp}>{n.app.split(".").slice(-1)[0]}</Text>
                      {!n.removed && n.title !== "" && (
                        <Text style={styles.notifLogTitle2} numberOfLines={1}>{n.title}</Text>
                      )}
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}
        </View>

        {/* Vibration section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Vibração</Text>
          </View>
          <View style={styles.vibContent}>
            <View style={styles.vibGrid}>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <Pressable
                  key={n}
                  style={styles.vibBtn}
                  onPress={async () => {
                    try {
                      const hex = await sendVibration(n);
                      console.log(`[vibration] ${n}x → ${hex}`);
                    } catch {
                      Alert.alert("Erro", "Falha ao enviar vibração");
                    }
                  }}
                >
                  <Text style={styles.vibBtnText}>{n}x</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        {/* Device info section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Informações</Text>
          </View>
          <InfoRow label="Firmware" value={info?.firmwareRevision} />
          <InfoRow label="Hardware" value={info?.hardwareRevision} />
          <InfoRow label="Software" value={info?.softwareRevision} />
          <InfoRow label="Fabricante" value={info?.manufacturerName} />
          <InfoRow label="Protocolo" value={info ? `v${info.protocolVersion}` : undefined} />
          <InfoRow label="AAS Version" value={info ? String(info.aasVersion) : undefined} />
          <InfoRow label="Product ID" value={info?.aasProductId} />
        </View>

        {/* Events section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Eventos</Text>
            <Pressable onPress={toggleEvents}>
              <Text style={[styles.toggleBtn, eventsOn && styles.toggleBtnActive]}>
                {eventsOn ? "● Monitorando" : "Iniciar"}
              </Text>
            </Pressable>
          </View>
          {eventsOn && (
            <ScrollView
              ref={logScrollRef}
              style={styles.eventLog}
              nestedScrollEnabled
            >
              {eventLog.length === 0 ? (
                <Text style={styles.eventWaiting}>Aguardando eventos...</Text>
              ) : (
                eventLog.map((e) => (
                  <View key={e.id} style={styles.eventEntry}>
                    <Text style={styles.eventTime}>{e.time}</Text>
                    <View style={styles.eventBadge}>
                      <Text style={styles.eventBadgeText}>{e.type}</Text>
                    </View>
                    <Text style={styles.eventName}>{e.event}</Text>
                  </View>
                ))
              )}
            </ScrollView>
          )}
          {!eventsOn && eventLog.length > 0 && (
            <Text style={styles.eventCount}>{eventLog.length} evento(s) registrado(s)</Text>
          )}
        </View>

        {/* Accelerometer section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Acelerômetro</Text>
            <Pressable onPress={toggleAccel}>
              <Text style={[styles.toggleBtn, accelOn && styles.toggleBtnActive]}>
                {accelOn ? "● Monitorando" : "Iniciar"}
              </Text>
            </Pressable>
          </View>
          {accelOn && accelData && (
            <View style={styles.accelGrid}>
              <AccelAxis label="X" value={accelData.x} color="#f87171" />
              <AccelAxis label="Y" value={accelData.y} color="#34d399" />
              <AccelAxis label="Z" value={accelData.z} color="#60a5fa" />
            </View>
          )}
          {accelOn && !accelData && (
            <Text style={styles.eventWaiting}>Aguardando dados...</Text>
          )}
        </View>

        {/* Debug / Uptime live */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Debug (Uptime live)</Text>
            <Pressable onPress={toggleDebug}>
              <Text style={[styles.toggleBtn, debugOn && styles.toggleBtnActive]}>
                {debugOn ? "● Monitorando" : "Iniciar"}
              </Text>
            </Pressable>
          </View>
          {debugOn && uptimeSeconds !== null && (
            <Text style={styles.debugUptime}>{formatUptime(uptimeSeconds)}</Text>
          )}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value?: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value ?? "—"}</Text>
    </View>
  );
}

function AccelAxis({ label, value, color }: { label: string; value: number; color: string }) {
  const pct = Math.min((value / 1023) * 100, 100);
  return (
    <View style={styles.accelAxis}>
      <Text style={[styles.accelLabel, { color }]}>{label}</Text>
      <View style={styles.accelBarBg}>
        <View style={[styles.accelBarFill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
      <Text style={styles.accelValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f1117" },

  center: {
    flex: 1,
    backgroundColor: "#0f1117",
    justifyContent: "center",
    alignItems: "center",
    padding: 32,
    gap: 16,
  },
  centerText: { color: "#9ca3af", fontSize: 15, textAlign: "center" },
  errorIcon: {
    color: "#f87171",
    fontSize: 40,
    fontWeight: "700",
    width: 64,
    height: 64,
    lineHeight: 64,
    textAlign: "center",
    backgroundColor: "#dc262620",
    borderRadius: 32,
    overflow: "hidden",
  },
  backButton: {
    backgroundColor: "#1f2937",
    borderRadius: 10,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: "#374151",
    marginTop: 8,
  },
  backButtonText: { color: "#9ca3af", fontWeight: "600" },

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
  headerBack: { width: 36, height: 36, justifyContent: "center", alignItems: "center" },
  headerBackText: { color: "#3b82f6", fontSize: 32, lineHeight: 36 },
  headerCenter: { flex: 1 },
  headerTitle: { color: "#fff", fontSize: 17, fontWeight: "700" },
  headerSub: { color: "#6b7280", fontSize: 11, marginTop: 1 },
  disconnectBtn: {
    backgroundColor: "#dc262622",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "#dc262644",
  },
  disconnectText: { color: "#f87171", fontSize: 12, fontWeight: "600" },

  scroll: { flex: 1 },
  scrollContent: { padding: 14, gap: 12 },

  // Stat cards row
  row: { flexDirection: "row", gap: 12 },
  statCard: {
    flex: 1,
    backgroundColor: "#1a1d2e",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#252840",
    alignItems: "center",
    gap: 4,
  },
  statLabel: { color: "#6b7280", fontSize: 12, fontWeight: "500" },
  statValue: { color: "#fff", fontSize: 24, fontWeight: "700" },
  statDanger: { color: "#f87171" },

  // Section
  section: {
    backgroundColor: "#1a1d2e",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#252840",
    overflow: "hidden",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#252840",
  },
  sectionTitle: { color: "#fff", fontSize: 14, fontWeight: "700" },
  refreshBtn: { color: "#3b82f6", fontSize: 12, fontWeight: "600" },

  // Mode
  modeRow: {
    flexDirection: "row",
    padding: 10,
    gap: 8,
  },
  modeBtn: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#0f1117",
    borderWidth: 1,
    borderColor: "#374151",
  },
  modeBtnActive: {
    backgroundColor: "#2563eb22",
    borderColor: "#2563eb",
  },
  modeBtnText: { color: "#9ca3af", fontSize: 13, fontWeight: "600" },
  modeBtnTextActive: { color: "#60a5fa" },

  // Time
  timeContent: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 12,
  },
  infoDelta: { color: "#6b7280", fontSize: 11, marginTop: 2 },
  syncBtn: {
    backgroundColor: "#2563eb",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  syncBtnText: { color: "#fff", fontSize: 13, fontWeight: "600" },

  // Info rows
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: "#1e2233",
  },
  infoLabel: { color: "#6b7280", fontSize: 13 },
  infoValue: { color: "#e5e7eb", fontSize: 13, fontFamily: "monospace" },

  // Toggle buttons
  toggleBtn: {
    color: "#3b82f6",
    fontSize: 12,
    fontWeight: "600",
  },
  toggleBtnActive: { color: "#a78bfa" },

  // Events
  eventLog: { maxHeight: 200 },
  eventWaiting: {
    color: "#4b5563",
    fontSize: 12,
    fontStyle: "italic",
    padding: 14,
  },
  eventCount: {
    color: "#4b5563",
    fontSize: 12,
    padding: 14,
  },
  eventEntry: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "#1e2233",
  },
  eventTime: { color: "#6b7280", fontSize: 11, fontFamily: "monospace" },
  eventBadge: {
    backgroundColor: "#7c3aed22",
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: "#7c3aed44",
  },
  eventBadgeText: { color: "#a78bfa", fontSize: 10, fontWeight: "700" },
  eventName: { color: "#e5e7eb", fontSize: 12, fontFamily: "monospace", flex: 1 },

  // Accelerometer
  accelGrid: { padding: 14, gap: 10 },
  accelAxis: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  accelLabel: { fontSize: 14, fontWeight: "700", width: 18, textAlign: "center" },
  accelBarBg: {
    flex: 1,
    height: 8,
    backgroundColor: "#0f1117",
    borderRadius: 4,
    overflow: "hidden",
  },
  accelBarFill: { height: 8, borderRadius: 4 },
  accelValue: { color: "#9ca3af", fontSize: 12, fontFamily: "monospace", width: 40, textAlign: "right" },

  // Alarm
  alarmContent: { padding: 14, gap: 10 },
  alarmSlotCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0f1117",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#374151",
    padding: 12,
    gap: 10,
  },
  alarmSlotCardSelected: {
    borderColor: "#7c3aed",
    backgroundColor: "#7c3aed10",
  },
  alarmSlotCardDisabled: {
    opacity: 0.6,
  },
  alarmSlotId: { color: "#6b7280", fontSize: 11, fontWeight: "600", fontFamily: "monospace" },
  alarmSlotTime: { color: "#fff", fontSize: 20, fontWeight: "700", fontFamily: "monospace" },
  alarmSlotDays: { color: "#9ca3af", fontSize: 11, marginTop: 2 },
  alarmToggleBtn: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#1a1d2e",
    borderWidth: 1,
    borderColor: "#374151",
  },
  alarmToggleBtnOn: {
    backgroundColor: "#16a34a22",
    borderColor: "#16a34a",
  },
  alarmToggleText: { color: "#6b7280", fontSize: 12, fontWeight: "700" },
  alarmToggleTextOn: { color: "#34d399" },
  addAlarmBtn: {
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#0f1117",
    borderWidth: 1,
    borderColor: "#374151",
    borderStyle: "dashed",
  },
  addAlarmText: { color: "#3b82f6", fontSize: 13, fontWeight: "600" },
  alarmEmpty: {
    color: "#4b5563",
    fontSize: 12,
    fontStyle: "italic",
    textAlign: "center",
    paddingVertical: 8,
  },
  alarmEditor: {
    backgroundColor: "#141725",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#252840",
    padding: 14,
    gap: 14,
  },
  alarmEditorHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  alarmEditorTitle: { color: "#a78bfa", fontSize: 13, fontWeight: "700" },
  removeAlarmText: { color: "#f87171", fontSize: 12, fontWeight: "600" },
  alarmTimeRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  alarmTimeUnit: { alignItems: "center", gap: 2 },
  alarmArrowBtn: {
    width: 44,
    height: 30,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#0f1117",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#374151",
  },
  alarmArrowText: { color: "#6b7280", fontSize: 12 },
  alarmTimeValue: {
    color: "#fff",
    fontSize: 36,
    fontWeight: "700",
    fontFamily: "monospace",
    width: 56,
    textAlign: "center",
  },
  alarmTimeSep: {
    color: "#6b7280",
    fontSize: 36,
    fontWeight: "700",
    marginBottom: 4,
  },
  alarmDaysRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },
  alarmDayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#0f1117",
    borderWidth: 1,
    borderColor: "#374151",
  },
  alarmDayBtnActive: {
    backgroundColor: "#2563eb22",
    borderColor: "#2563eb",
  },
  alarmDayText: { color: "#6b7280", fontSize: 12, fontWeight: "700" },
  alarmDayTextActive: { color: "#60a5fa" },
  alarmSmartRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  alarmSmartBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#0f1117",
    borderWidth: 1,
    borderColor: "#374151",
  },
  alarmSmartBtnText: { color: "#9ca3af", fontSize: 16, fontWeight: "700" },
  alarmSmartValue: {
    color: "#e5e7eb",
    fontSize: 14,
    fontFamily: "monospace",
    width: 56,
    textAlign: "center",
  },
  alarmLogArea: {
    borderTopWidth: 1,
    borderTopColor: "#252840",
  },
  alarmLogHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#1e2233",
  },
  alarmLogTitle: { color: "#6b7280", fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  alarmLogScroll: { maxHeight: 160 },
  alarmLogEntry: {
    flexDirection: "row",
    paddingHorizontal: 14,
    paddingVertical: 4,
    gap: 8,
  },
  alarmLogTime: { color: "#4b5563", fontSize: 10, fontFamily: "monospace" },
  alarmLogText: { color: "#9ca3af", fontSize: 11, fontFamily: "monospace", flex: 1 },

  // Night Mode
  nightContent: { padding: 14, gap: 14, alignItems: "center" },
  nightEnabledBtn: {
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
    backgroundColor: "#0f1117",
    borderWidth: 1,
    borderColor: "#374151",
  },
  nightEnabledBtnActive: {
    backgroundColor: "#6366f122",
    borderColor: "#6366f1",
  },
  nightEnabledText: { color: "#9ca3af", fontSize: 13, fontWeight: "600" },
  nightEnabledTextActive: { color: "#a5b4fc" },
  nightTimesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  nightTimeLabel: { color: "#6b7280", fontSize: 11, fontWeight: "600", textTransform: "uppercase" },
  nightTimeValue: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "700",
    fontFamily: "monospace",
    width: 40,
    textAlign: "center",
  },
  nightTimeSeparator: { color: "#4b5563", fontSize: 24, marginTop: 20 },
  nightLogText: {
    color: "#9ca3af",
    fontSize: 11,
    fontFamily: "monospace",
    textAlign: "center",
  },

  // Link Loss
  linkLossContent: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 12,
  },
  linkLossBtns: { flexDirection: "row", gap: 8 },
  linkLossBtn: {
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: "#0f1117",
    borderWidth: 1,
    borderColor: "#374151",
  },
  linkLossBtnActive: {
    backgroundColor: "#16a34a22",
    borderColor: "#16a34a",
  },
  linkLossBtnOff: {
    backgroundColor: "#dc262622",
    borderColor: "#dc2626",
  },
  linkLossBtnDisabled: { opacity: 0.4 },
  linkLossBtnText: { color: "#9ca3af", fontSize: 13, fontWeight: "600" },
  linkLossBtnTextActive: { color: "#34d399" },
  linkLossBtnTextOff: { color: "#f87171" },

  // Call Vibration
  callContent: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 12,
  },
  callStateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
  },
  callStateDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#374151",
  },
  callStateDotRinging: {
    backgroundColor: "#f59e0b",
  },
  callStateText: {
    color: "#6b7280",
    fontSize: 12,
  },
  callStateTextRinging: {
    color: "#f59e0b",
    fontWeight: "700",
  },
  callTestBtn: {
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: "#0f1117",
    borderWidth: 1,
    borderColor: "#374151",
  },
  callTestBtnText: { color: "#f59e0b", fontSize: 13, fontWeight: "600" },

  // Notifications
  notifContent: { padding: 14, gap: 12 },
  notifPermBanner: {
    backgroundColor: "#dc262618",
    borderBottomWidth: 1,
    borderBottomColor: "#dc262640",
    padding: 10,
  },
  notifPermBannerText: { color: "#f87171", fontSize: 12, textAlign: "center" },
  notifCountBadge: {
    backgroundColor: "#7c3aed",
    color: "#fff",
    fontSize: 11,
    fontWeight: "700",
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 1,
    overflow: "hidden",
  },
  notifAppsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  notifAppsTitle: { color: "#6b7280", fontSize: 12, fontWeight: "600" },
  notifAppsHint: { color: "#374151", fontSize: 11, fontStyle: "italic" },
  notifAppsEmpty: {
    color: "#374151",
    fontSize: 12,
    fontStyle: "italic",
    textAlign: "center",
    paddingVertical: 8,
  },
  notifAppsList: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  notifAppChip: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#0f1117",
    borderWidth: 1,
    borderColor: "#374151",
    maxWidth: "47%",
  },
  notifAppChipActive: {
    backgroundColor: "#7c3aed22",
    borderColor: "#7c3aed",
  },
  notifAppChipText: {
    color: "#9ca3af",
    fontSize: 12,
    fontWeight: "700",
  },
  notifAppChipTextActive: { color: "#a78bfa" },
  notifAppChipPkg: {
    color: "#4b5563",
    fontSize: 9,
    fontFamily: "monospace",
  },
  notifAppChipPkgActive: { color: "#7c3aed88" },
  notifClearBtn: {
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#0f1117",
    borderWidth: 1,
    borderColor: "#374151",
    marginTop: 4,
  },
  notifClearBtnText: { color: "#9ca3af", fontSize: 13, fontWeight: "600" },
  notifLogArea: {
    borderTopWidth: 1,
    borderTopColor: "#252840",
  },
  notifLogHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#1e2233",
  },
  notifLogTitle: { color: "#6b7280", fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  notifLogScroll: { maxHeight: 180 },
  notifLogEntry: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 5,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "#1e2233",
  },
  notifLogTime: { color: "#4b5563", fontSize: 10, fontFamily: "monospace" },
  notifLogBadge: {
    backgroundColor: "#2563eb22",
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: "#2563eb44",
  },
  notifLogBadgeRemoved: {
    backgroundColor: "#dc262622",
    borderColor: "#dc262644",
  },
  notifLogBadgeText: { color: "#9ca3af", fontSize: 10, fontWeight: "700" },
  notifLogApp: { color: "#e5e7eb", fontSize: 12, fontWeight: "600" },
  notifLogTitle2: { color: "#6b7280", fontSize: 11 },

  // Vibration
  vibContent: { padding: 10 },
  vibGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "center",
  },
  vibBtn: {
    width: 52,
    height: 40,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#0f1117",
    borderWidth: 1,
    borderColor: "#374151",
  },
  vibBtnText: { color: "#f59e0b", fontSize: 14, fontWeight: "700" },

  // Debug
  debugUptime: {
    color: "#34d399",
    fontSize: 20,
    fontWeight: "700",
    fontFamily: "monospace",
    padding: 14,
    textAlign: "center",
  },
});
