import { ROUTES } from '../routes/paths';
import { expandAccountModules } from './accountModules';

/** @typedef {{ path: string, label: string, tone?: string, icon?: string, moduleKey: string, id?: string, children?: Array<{ path: string, label: string, tone?: string, moduleKey: string }> }} NavItem */

/** @type {NavItem[]} */
export const NAV_ITEMS = [
  {
    path: ROUTES.MONITOR,
    label: 'Monitor PLC',
    tone: 'violet',
    moduleKey: 'monitor',
    icon: 'M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  },
  {
    path: ROUTES.MACHINE_INFO,
    label: 'Machine Info',
    tone: 'green',
    moduleKey: 'machine-info',
    icon: 'M9 3H5a2 2 0 00-2 2v4m6-6h10a2 2 0 012 2v4M9 3v18m0 0h10a2 2 0 002-2V9M9 21H5a2 2 0 01-2-2V9m0 0h18',
  },
  {
    path: ROUTES.REPORTS,
    label: 'Reports',
    tone: 'blue',
    moduleKey: 'reports',
    icon: 'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  },
  {
    path: ROUTES.CAMERA_VIDEOS,
    label: 'Camera Videos',
    tone: 'purple',
    moduleKey: 'camera-videos',
    icon: 'M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z',
  },
  {
    path: ROUTES.SAVED_VIDEOS,
    label: 'Saved Videos',
    tone: 'cyan',
    moduleKey: 'saved-videos',
    icon: 'M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4',
  },
  {
    path: ROUTES.SAVED_IMAGES,
    label: 'Saved Images',
    tone: 'amber',
    moduleKey: 'saved-images',
    icon: 'M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z',
  },
  {
    path: ROUTES.GPS,
    label: 'GPS Tracking',
    tone: 'rose',
    moduleKey: 'gps',
    icon: 'M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z M15 11a3 3 0 11-6 0 3 3 0 016 0z',
  },
  {
    path: ROUTES.LIVE_MAP,
    label: 'Live Map',
    tone: 'violet',
    moduleKey: 'live-map',
    icon: 'M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-1.447-.894L15 4m0 13V4m0 0L9 7',
  },
  {
    path: ROUTES.SWEEPER_MONITORING,
    label: 'Sweeper Monitoring',
    tone: 'green',
    moduleKey: 'sweeper-monitoring',
    icon: 'M4 14c2-2 4-2 6 0s4 2 6 0M6 10l2-2M12 10l2-2M18 10l2-2',
  },
  {
    path: ROUTES.VEHICLE_HISTORY,
    label: 'Vehicle History',
    tone: 'purple',
    moduleKey: 'vehicle-history',
    icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    id: 'sweeping-mgmt',
    label: 'Sweeping Mgmt',
    tone: 'indigo',
    moduleKey: 'sweeping-mgmt',
    icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
    children: [
      { path: ROUTES.SWEEPING_PROJECT, label: 'Project', tone: 'violet', moduleKey: 'sweeping-project' },
      { path: ROUTES.SWEEPING_MACHINES, label: 'Machines', tone: 'green', moduleKey: 'sweeping-machines' },
      { path: ROUTES.SWEEPING_ROADS, label: 'Roads', tone: 'blue', moduleKey: 'sweeping-roads' },
      { path: ROUTES.SWEEPING_DAILY_PLAN, label: 'Daily Plan', tone: 'purple', moduleKey: 'sweeping-daily-plan' },
      {
        path: ROUTES.SWEEPING_MACHINE_TRACKING,
        label: 'Machine Tracking',
        tone: 'rose',
        moduleKey: 'sweeping-machine-tracking',
      },
      {
        path: ROUTES.SWEEPING_PLAN_VS_ACTUAL,
        label: 'Plan vs Actual',
        tone: 'amber',
        moduleKey: 'sweeping-plan-vs-actual',
      },
    ],
  },
  {
    path: ROUTES.SUPERADMIN,
    label: 'Admin',
    tone: 'amber',
    superadminOnly: true,
    icon: 'M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z',
  },
  {
    path: ROUTES.SUPERADMIN,
    label: 'Admin',
    tone: 'slate',
    moduleKey: 'accounts-admins',
    hideForSuperadmin: true,
    icon: 'M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    path: ROUTES.USERS,
    label: 'Users',
    tone: 'cyan',
    moduleKey: 'accounts-users',
    icon: 'M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z',
  },
];

/**
 * Admin/user: each granted module = one sidebar row (sweeping sub-modules are flattened, not one foldable group).
 */
export function filterNavByModules(items, role, allowedModules) {
  if (role === 'superadmin') {
    return items.filter((item) => !item.hideForSuperadmin);
  }
  const allowed = new Set(expandAccountModules(allowedModules));
  const out = [];

  for (const item of items) {
    if (item.superadminOnly) continue;
    if (item.children?.length) {
      for (const child of item.children) {
        if (!allowed.has(child.moduleKey)) continue;
        out.push({
          path: child.path,
          label: child.label,
          tone: child.tone,
          moduleKey: child.moduleKey,
          icon: child.icon || item.icon,
        });
      }
      continue;
    }
    if (
      item.moduleKey === 'saved-images' &&
      (allowed.has('saved-images') || allowed.has('saved-videos') || allowed.has('camera-videos'))
    ) {
      out.push(item);
      continue;
    }
    if (item.moduleKey && allowed.has(item.moduleKey)) {
      out.push(item);
    }
  }
  return out;
}