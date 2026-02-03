# Attendance

Desktop app for student attendance: student list, take attendance, and reports. Built with Electron, React, and Tailwind CSS.

## Setup

```bash
npm install
npm run dev
```

## Scripts

| Command        | Description                    |
|----------------|--------------------------------|
| `npm run dev`  | Run app with hot reload        |
| `npm run build` | Build for all platforms        |
| `npm run build:win` | Build Windows installer only |
| `npm run preview` | Preview production build   |

## Project structure

```
electron/
├── electron/           # Main process + preload
│   ├── main/
│   └── preload/
├── src/                # Renderer (React)
│   ├── pages/          # Dashboard, StudentList, TakeAttendance, Report
│   ├── data/           # Dummy data
│   ├── types/          # TypeScript types
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── public/
├── vite.config.ts
├── electron-builder.json
└── package.json
```

## Server API sync (every 5 min)

The app sends attendance data to your server every 5 minutes. You can set **API URL**, **Device IP**, and **Device Port** in the app.

1. **Settings (in app):** Open **Settings** in the sidebar and set:
   - **Server API URL** – e.g. `https://your-server.com/api/attendance/sync`
   - **Device IP** – your device IP (e.g. ZKTeco K50A: `192.168.1.100`)
   - **Device Port** – default `4370` for ZKTeco; change if your device uses another port  
   Click **Save**. Config is stored in the app data folder and used on next sync.

2. **Optional – env override:** You can still set `ATTENDANCE_API_URL` before starting; it overrides the saved API URL.

3. **Request:** Main process POSTs JSON:
   - `students`, `attendance`
   - `deviceIp`, `devicePort` (from Settings)
   - `deviceId` – `"IP:port"` when device is set, else `"local"`
   - `syncedAt` – ISO timestamp

4. **UI:** Sidebar has “Sync now” and last sync status. Sync runs every 5 minutes after the first data push.

## Distributing

After `npm run build:win`, the installer is at:

`release/{version}/Attendance_{version}.exe`

Share that file with users; they run it to install.
