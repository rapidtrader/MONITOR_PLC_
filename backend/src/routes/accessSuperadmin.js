const express = require('express');
const User = require('../models/User');
const {
  APP_MODULES,
  ADMIN_ACCOUNT_MODULES,
  ALL_MODULE_KEYS,
  DEFAULT_ADMIN_MODULES,
  DEFAULT_USER_MODULES,
} = require('../constants/appModules');
const { requireAuth, requireRoles } = require('../middleware/requireAuth');
const { enrichAuthModules } = require('../middleware/enrichAuthModules');

const router = express.Router();
const TARGET_ROLE = 'superadmin';

router.use(requireAuth);
router.use(enrichAuthModules);
router.use(requireRoles('superadmin'));

router.get('/modules-catalog', async (_req, res) => {
  return res.json({
    success: true,
    data: {
      modules: [...APP_MODULES, ...ADMIN_ACCOUNT_MODULES],
      allKeys: ALL_MODULE_KEYS,
      defaults: { admin: DEFAULT_ADMIN_MODULES, user: DEFAULT_USER_MODULES },
    },
  });
});

router.get('/', async (_req, res) => {
  try {
    const rows = await User.listAccounts({
      viewerRole: 'superadmin',
      viewerModules: ALL_MODULE_KEYS,
    });
    const data = rows.filter((r) => r.role === TARGET_ROLE);
    return res.json({ success: true, data });
  } catch (error) {
    console.error('GET /superadmin:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const isActive = req.body.isActive;
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ success: false, message: 'isActive (boolean) is required' });
    }
    const target = await User.findById(id, TARGET_ROLE);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Superadmin account not found' });
    }
    if (req.auth.userId === id && !isActive) {
      return res.status(400).json({ success: false, message: 'Cannot deactivate your own superadmin account' });
    }
    const updated = await User.setActive(id, TARGET_ROLE, isActive);
    return res.json({ success: true, data: User.serialize(updated) });
  } catch (error) {
    const status = error.status || 400;
    if (status >= 500) console.error('PATCH /superadmin:', error.message);
    return res.status(status).json({ success: false, message: error.message });
  }
});

module.exports = router;