const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { canManageAdmins } = require('../constants/accountAccess');
const { assignableModuleSet, validateModulesSubset } = require('../constants/assignableModules');
const { APP_MODULES, ADMIN_ACCOUNT_MODULES, DEFAULT_ADMIN_MODULES } = require('../constants/appModules');
const { listMachineAssignCatalog, validateMachinesSubset } = require('../constants/assignableMachines');
const { requireAuth, requireRoles } = require('../middleware/requireAuth');
const { enrichAuthModules } = require('../middleware/enrichAuthModules');

const router = express.Router();
const SALT_ROUNDS = 10;
const TARGET_ROLE = 'admin';

router.use(requireAuth);
router.use(enrichAuthModules);

router.get('/machines-catalog', async (req, res) => {
  if (!canManageAdmins(req.auth)) {
    return res.status(403).json({ success: false, message: 'Admin accounts module required' });
  }
  try {
    const machines = await listMachineAssignCatalog(req.auth);
    return res.json({ success: true, data: { machines } });
  } catch (error) {
    console.error('GET accounts/admins machines-catalog:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/modules-catalog', async (req, res) => {
  if (!canManageAdmins(req.auth)) {
    return res.status(403).json({ success: false, message: 'Admin accounts module required' });
  }
  const allowed = assignableModuleSet(req.auth);
  const catalog = [...APP_MODULES, ...ADMIN_ACCOUNT_MODULES];
  const modules = catalog.filter((m) => allowed.has(m.key));
  const defaultAdmin = DEFAULT_ADMIN_MODULES.filter((k) => allowed.has(k));
  return res.json({
    success: true,
    data: { modules, defaults: { admin: defaultAdmin.length ? defaultAdmin : modules.map((m) => m.key) } },
  });
});

router.get('/', async (req, res) => {
  if (!canManageAdmins(req.auth)) {
    return res.status(403).json({ success: false, message: 'Admin accounts module required' });
  }
  try {
    const rows = await User.listAccounts({
      viewerRole: req.auth.role,
      viewerModules: req.auth.allowedModules,
    });
    const data = rows.filter((r) => r.role === TARGET_ROLE);
    return res.json({ success: true, data });
  } catch (error) {
    console.error('GET accounts/admins:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/', async (req, res) => {
  if (!canManageAdmins(req.auth)) {
    return res.status(403).json({ success: false, message: 'Admin accounts module required' });
  }
  try {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    let modules;
    if (Array.isArray(req.body.modules) && req.body.modules.length) {
      modules = validateModulesSubset(req.body.modules, req.auth, TARGET_ROLE);
    }
    let machineIds;
    if (Array.isArray(req.body.machineIds)) {
      machineIds = await validateMachinesSubset(req.body.machineIds, req.auth);
    }
    const allowedCameras =
      req.body.allowedCameras && typeof req.body.allowedCameras === 'object'
        ? req.body.allowedCameras
        : undefined;
    const created = await User.createStaff({
      username,
      passwordHash,
      role: TARGET_ROLE,
      modules,
      machineIds,
      allowedCameras,
      createdBy: req.auth?.username,
      email: req.body.email,
      phone: req.body.phone,
    });
    return res.status(201).json({ success: true, data: User.serialize(created) });
  } catch (error) {
    const status = error.status || 400;
    if (status >= 500) console.error('POST accounts/admins:', error.message);
    return res.status(status).json({ success: false, message: error.message });
  }
});

router.patch('/:id', async (req, res) => {
  if (!canManageAdmins(req.auth)) {
    return res.status(403).json({ success: false, message: 'Admin accounts module required' });
  }
  try {
    const id = String(req.params.id || '').trim();
    const role = String(req.body.role || TARGET_ROLE).trim().toLowerCase();
    const isActive = req.body.isActive;
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ success: false, message: 'isActive (boolean) is required' });
    }
    if (role !== TARGET_ROLE) {
      return res.status(400).json({ success: false, message: 'role must be admin' });
    }
    const target = await User.findById(id, TARGET_ROLE);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }
    const updated = await User.setActive(id, TARGET_ROLE, isActive);
    return res.json({ success: true, data: User.serialize(updated) });
  } catch (error) {
    const status = error.status || 400;
    if (status >= 500) console.error('PATCH accounts/admins:', error.message);
    return res.status(status).json({ success: false, message: error.message });
  }
});

router.patch('/:id/modules', async (req, res) => {
  if (!canManageAdmins(req.auth)) {
    return res.status(403).json({ success: false, message: 'Admin accounts module required' });
  }
  try {
    const id = String(req.params.id || '').trim();
    const modules = validateModulesSubset(req.body.modules, req.auth, TARGET_ROLE);
    const target = await User.findById(id, TARGET_ROLE);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Admin account not found' });
    }
    const updated = await User.setAllowedModules(id, modules, TARGET_ROLE);
    return res.json({ success: true, data: User.serialize(updated) });
  } catch (error) {
    const status = error.status || 400;
    if (status >= 500) console.error('PATCH accounts/admins modules:', error.message);
    return res.status(status).json({ success: false, message: error.message });
  }
});

router.patch('/:id/machines', async (req, res) => {
  if (!canManageAdmins(req.auth)) {
    return res.status(403).json({ success: false, message: 'Admin accounts module required' });
  }
  try {
    const id = String(req.params.id || '').trim();
    const machineIds = await validateMachinesSubset(req.body.machineIds, req.auth);
    const allowedCameras =
      req.body.allowedCameras !== undefined ? req.body.allowedCameras : undefined;
    const target = await User.findById(id, TARGET_ROLE);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Admin account not found' });
    }
    const updated = await User.setAllowedMachines(id, machineIds, TARGET_ROLE, allowedCameras);
    return res.json({ success: true, data: User.serialize(updated) });
  } catch (error) {
    const status = error.status || 400;
    if (status >= 500) console.error('PATCH accounts/admins machines:', error.message);
    return res.status(status).json({ success: false, message: error.message });
  }
});

module.exports = router;