import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { importAllData, generateExcelOnDemand, getStoredExcelInfo } from '@/database/db';

interface BackupResult {
  success: boolean;
  error?: string;
}

interface BackupContextType {
  isGoogleConnected: boolean;
  lastSyncTime: string | null;
  isSyncing: boolean;
  excelFile: { name: string; generatedAt: string } | null;
  connectGoogle: () => Promise<{ success: boolean; error?: string }>;
  disconnectGoogle: () => Promise<void>;
  backupNow: () => Promise<BackupResult>;
  restoreFromBackup: () => Promise<{ success: boolean; items?: number; error?: string }>;
  downloadExcelFile: () => Promise<void>;
  downloadCSVFile: () => Promise<void>;
  downloadJSONFile: () => Promise<void>;
  importFromJSON: (file: File) => Promise<boolean>;
}

const BackupContext = createContext<BackupContextType | null>(null);

const drive = () => import('@/utils/googleDrive').then(m => m.googleDriveService);
const saveFile = async (blob: Blob, name: string) => (await import('file-saver')).saveAs(blob, name);

const AUTH_ERROR_MSG = 'Google session expire ho gaya. Neeche se dobara Connect karein.';
const NETWORK_ERROR_MSG = 'Upload fail hua. Internet check karke dobara try karein.';

export function BackupProvider({ children }: { children: ReactNode }) {
  const [isGoogleConnected, setIsGoogleConnected] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(localStorage.getItem('stockverify_last_sync'));
  const [isSyncing, setIsSyncing] = useState(false);
  const [excelFile, setExcelFile] = useState<{ name: string; generatedAt: string } | null>(null);
  const connectedRef = useRef(false);

  const markDisconnected = useCallback(() => {
    setIsGoogleConnected(false);
    connectedRef.current = false;
  }, []);

  const loadExcelInfo = useCallback(async () => {
    const info = await getStoredExcelInfo();
    if (info) setExcelFile(info);
  }, []);

  // On mount: don't just trust the stored token - validate it with Google and
  // silently refresh if expired, so the ON/OFF status is always honest.
  useEffect(() => {
    loadExcelInfo();
    drive().then(async gd => {
      let connected = gd.isConnected();
      if (connected) connected = await gd.ensureConnected();
      setIsGoogleConnected(connected);
      connectedRef.current = connected;
    });
  }, [loadExcelInfo]);

  const backupNow = useCallback(async (): Promise<BackupResult> => {
    setIsSyncing(true);
    try {
      const gd = await drive();
      const { generateExcel, generateJSON, generateCSV } = await import('@/utils/inventoryExport');

      // JSON = real backup; Excel/CSV extras, failure inme JSON ko nahi rokta.
      const jsonData = await generateJSON();
      let excelBlob: Blob | null = null;
      try {
        excelBlob = await generateExcel();
      } catch (e) {
        console.error('Excel generation failed - JSON backup will still continue:', e);
      }
      let csvData = '';
      try {
        csvData = await generateCSV();
      } catch (e) {
        console.error('CSV generation failed:', e);
      }

      const result = await gd.uploadBackupFiles(excelBlob, jsonData, csvData);

      if (result === 'auth') {
        markDisconnected();
        return { success: false, error: AUTH_ERROR_MSG };
      }
      if (result === 'error') {
        const detail = gd.getLastError();
        return { success: false, error: detail ? `${NETWORK_ERROR_MSG} (${detail})` : NETWORK_ERROR_MSG };
      }

      const now = new Date().toISOString();
      setLastSyncTime(now);
      localStorage.setItem('stockverify_last_sync', now);
      setIsGoogleConnected(true);
      connectedRef.current = true;
      return { success: true };
    } catch {
      return { success: false, error: 'Backup fail hua. Dobara try karein.' };
    }
    finally { setIsSyncing(false); }
  }, [markDisconnected]);

  // Roz 2 AM par backup (self-rescheduling - ek hi timer, koi leak nahi)
  useEffect(() => {
    if (!isGoogleConnected) return;
    let timer = 0;
    const schedule = () => {
      const now = new Date();
      const next = new Date(now);
      next.setHours(2, 0, 0, 0);
      if (next <= now) next.setDate(next.getDate() + 1);
      timer = window.setTimeout(() => {
        if (connectedRef.current) void backupNow();
        schedule();
      }, next.getTime() - now.getTime());
    };
    schedule();
    return () => clearTimeout(timer);
  }, [isGoogleConnected, backupNow]);

  const connectGoogle = useCallback(async () => {
    setIsSyncing(true);
    try {
      const result = await (await drive()).signIn();
      if (result.success) {
        setIsGoogleConnected(true);
        connectedRef.current = true;
      }
      return result;
    } finally { setIsSyncing(false); }
  }, []);

  const disconnectGoogle = useCallback(async () => {
    await (await drive()).signOut();
    setIsGoogleConnected(false);
    connectedRef.current = false;
    setLastSyncTime(null);
    localStorage.removeItem('stockverify_last_sync');
  }, []);

  const restoreFromBackup = useCallback(async (): Promise<{ success: boolean; items?: number; error?: string }> => {
    setIsSyncing(true);
    try {
      const gd = await drive();
      await gd.ensureConnected();
      if (!gd.isConnected()) {
        markDisconnected();
        return { success: false, error: AUTH_ERROR_MSG };
      }
      const str = await gd.downloadJSONBackup();
      if (str) {
        const data = JSON.parse(str);
        if (Array.isArray(data.items)) {
          const result = await importAllData(data);
          return { success: true, items: result.items };
        }
      }
      return { success: false, error: 'Drive me koi backup file nahi mili.' };
    } catch (e: any) {
      if (e?.name === 'DriveAuthError') {
        markDisconnected();
        return { success: false, error: AUTH_ERROR_MSG };
      }
      return { success: false, error: 'Restore fail hua. Dobara try karein.' };
    }
    finally { setIsSyncing(false); }
  }, [markDisconnected]);

  const downloadExcelFile = useCallback(async () => {
    setIsSyncing(true);
    try {
      const result = await generateExcelOnDemand();
      if (result) { await saveFile(result.blob, 'Stock Verify.xlsx'); setExcelFile({ name: 'Stock Verify.xlsx', generatedAt: result.generatedAt }); }
    } finally { setIsSyncing(false); }
  }, []);

  const downloadCSVFile = useCallback(async () => {
    setIsSyncing(true);
    try {
      const { generateCSV } = await import('@/utils/inventoryExport');
      await saveFile(new Blob(['\uFEFF' + (await generateCSV()).replace(/^\uFEFF/, '')], { type: 'text/csv' }), 'Stock Verify.csv');
    } finally { setIsSyncing(false); }
  }, []);

  const downloadJSONFile = useCallback(async () => {
    setIsSyncing(true);
    try {
      const { generateJSON } = await import('@/utils/inventoryExport');
      await saveFile(new Blob([await generateJSON()], { type: 'application/json' }), 'Stock Verify.json');
    } finally { setIsSyncing(false); }
  }, []);

  const importFromJSON = useCallback(async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      if (data.items && Array.isArray(data.items)) { await importAllData(data); return true; }
      return false;
    } catch { return false; }
  }, []);

  return (
    <BackupContext.Provider value={{
      isGoogleConnected, lastSyncTime, isSyncing, excelFile,
      connectGoogle, disconnectGoogle, backupNow, restoreFromBackup,
      downloadExcelFile, downloadCSVFile, downloadJSONFile, importFromJSON,
    }}>
      {children}
    </BackupContext.Provider>
  );
}

export function useBackup() {
  const ctx = useContext(BackupContext);
  if (!ctx) throw new Error('useBackup must be used within BackupProvider');
  return ctx;
}
