import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const initialFolder = process.platform === 'win32' ? 'D:\\SongHaven - SONGS' : path.join(os.homedir(), 'Downloads');
const preferences = path.join(process.env.LOCALAPPDATA || process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'),
  'GuitarDrop', 'songs-folder.txt');

async function chooseWindowsFolder(current) {
  const script = `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Windows.Forms
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $picker = [System.Windows.Forms.FolderBrowserDialog]::new()
    $owner = [System.Windows.Forms.Form]::new()
    try {
      $owner.TopMost = $true
      $picker.Description = 'Choose your GuitarDrop songs folder'
      $picker.ShowNewFolderButton = $false
      $picker.SelectedPath = $env:GUITARDROP_PICKER_START
      if ($picker.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {
        [Console]::Write($picker.SelectedPath)
      }
    } finally {
      $picker.Dispose()
      $owner.Dispose()
    }`;
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-STA', '-Command', script], {
    windowsHide: true, env: { ...process.env, GUITARDROP_PICKER_START: current }
  });
  return stdout || null;
}

export function songsFolder(defaultFolder = process.env.GUITARDROP_TABS_DIR || initialFolder, {
  preferenceFile = preferences, pick = process.platform === 'win32' ? chooseWindowsFolder : null
} = {}) {
  async function current() {
    try {
      const saved = await readFile(preferenceFile, 'utf8');
      if (!path.isAbsolute(saved)) throw Error('The saved songs folder path is invalid.');
      return saved;
    } catch (error) {
      if (error.code === 'ENOENT') return defaultFolder;
      throw error;
    }
  }
  async function saveChoice() {
    const selected = await pick(await current());
    if (!selected) return false;
    if (!path.isAbsolute(selected) || !(await stat(selected)).isDirectory()) throw Error('Choose an existing folder.');
    await mkdir(path.dirname(preferenceFile), { recursive: true });
    const temp = preferenceFile + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temp, selected, { flag: 'wx' });
      await rename(temp, preferenceFile);
    } catch (error) {
      await unlink(temp).catch(() => {});
      throw error;
    }
    return true;
  }
  return { current, canChoose: Boolean(pick), choose: saveChoice };
}
