import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import isDev from 'electron-is-dev';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;

async function createWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 980,
    minHeight: 720,
    title: 'Shipping Label Imposer',
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
    return;
  }

  await mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
}

app.whenReady().then(async () => {
  await createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('dialog:open-pdfs', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'Open shipping label PDFs',
    filters: [
      {
        name: 'PDF documents',
        extensions: ['pdf'],
      },
    ],
    properties: ['openFile', 'multiSelections'],
  });

  if (result.canceled) return [];

  return await Promise.all(
    result.filePaths.map(async (filePath) => {
      const data = await readFile(filePath);

      return {
        name: path.basename(filePath),
        data: data.buffer.slice(
          data.byteOffset,
          data.byteOffset + data.byteLength
        ),
      };
    })
  );
});

ipcMain.handle(
  'pdf:save',
  async (_event, bytes: ArrayBuffer, suggestedName: string) => {
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: 'Save merged A4 PDF',
      defaultPath: suggestedName,
      filters: [
        {
          name: 'PDF document',
          extensions: ['pdf'],
        },
      ],
    });

    if (result.canceled || !result.filePath) {
      return { saved: false };
    }

    await writeFile(result.filePath, Buffer.from(bytes));
    await shell.showItemInFolder(result.filePath);

    return {
      saved: true,
      filePath: result.filePath,
    };
  }
);

ipcMain.handle('pdf:print', async (_event, bytes: ArrayBuffer) => {
  const tempDir = path.join(
    app.getPath('temp'),
    'shipping-label-imposer'
  );

  await mkdir(tempDir, { recursive: true });

  const pdfPath = path.join(
    tempDir,
    'Merged_A4_' + Date.now() + '.pdf'
  );

  await writeFile(pdfPath, Buffer.from(bytes));

  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  await printWindow.loadURL('file://' + pdfPath.replace(/\\/g, '/'));

  return await new Promise<{ printed: boolean }>((resolve, reject) => {
    printWindow.webContents.print(
      {
        silent: false,
        printBackground: true,
        landscape: false,
        margins: {
          marginType: 'none',
        },
        pageSize: 'A4',
        scaleFactor: 100,
      },
      (success, failureReason) => {
        printWindow.close();

        if (success) {
          resolve({ printed: true });
        } else {
          reject(
            new Error(failureReason || 'The print job did not complete.')
          );
        }
      }
    );
  });
});