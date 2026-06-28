import { contextBridge, ipcRenderer } from 'electron';
interface NativePdfFile { name: string; data: ArrayBuffer; }
const bridge = {
  openPdfs: () => ipcRenderer.invoke('dialog:open-pdfs') as Promise<NativePdfFile[]>,
  savePdf: (bytes: ArrayBuffer, suggestedName: string) => ipcRenderer.invoke('pdf:save', bytes, suggestedName) as Promise<{ saved: boolean; filePath?: string }>,
  printPdf: (bytes: ArrayBuffer) => ipcRenderer.invoke('pdf:print', bytes) as Promise<{ printed: boolean }>
};
contextBridge.exposeInMainWorld('electronAPI', bridge);
