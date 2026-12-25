const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { modulesForAccount } = require('../constants/appModules');
const { machinesForAccount, camerasForAccount } = require('../constants/machineAccess');

const JWT_SECRET = process.env.JWT_SECRET || 'hmi32-dev-secret-change-in-production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const SALT_ROUNDS = 10;

const normalizeUsername = (username) => String(username || '').trim().toLowerCase();

const createToken = (user) => {
  const role = user.role || 'superadmin';
  return jwt.sign(
    {
      userId: String(user._id),
      username: user.username,
      role,
      allowedModules: modulesForAccount(role, user.allowedModules),
      allowedMachineIds: (() => {
        const m = machinesForAccount(role, user.allowedMachineIds);
        return m === null ? null : m;
      })(),
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN },
  );
};

const hasAnyUsers = async () => {
  const count = await User.countUsers();
  return count > 0;
};

const isSignupAllowed = async () => {
  const open = String(process.env.AUTH_ALLOW_SIGNUP || '').trim();
  if (open === '1' || open.toLowerCase() === 'true') return true;
  return !(await hasAnyUsers());
};

const registerUser = async (username, password) => {
  if (!(await isSignupAllowed())) {
    throw new Error('Registration is closed');
  }

  const normalized = normalizeUsername(username);
  const plainPassword = String(password || '');

  if (!normalized) {
    throw new Error('Username is required');
  }
  if (normalized.length < 3) {
    throw new Error('Username must be at least 3 characters');
  }
  if (plainPassword.length < 6) {
    throw new Error('Password must be at least 6 characters');
  }

  const existing = await User.findByUsername(normalized);
  if (existing) {
    throw new Error('Username already exists');
  }
  if ((await User.countInTable('superadmin')) >= 1) {
    throw new Error('Superadmin already exists');
  }

  const passwordHash = await bcrypt.hash(plainPassword, SALT_ROUNDS);
  const user = await User.create({ username: normalized, passwordHash }, 'superadmin');

  const token = createToken(user);
  return {
    token,
    user: {
      id: String(user._id),
      username: user.username,
      role: user.role || 'superadmin',
      allowedModules: modulesForAccount(user.role, user.allowedModules),
    },
  };
};

const loginUser = async (username, password) => {
  const normalized = normalizeUsername(username);
  const plainPassword = String(password || '');

  if (!normalized || !plainPassword) {
    throw new Error('Username and password are required');
  }

  const user = await User.findByUsername(normalized);
  if (!user) {
    throw new Error('Invalid username or password');
  }
  if (user.is_active === false) {
    throw new Error('Account is disabled');
  }

  const valid = await bcrypt.compare(plainPassword, user.password_hash);
  if (!valid) {
    throw new Error('Invalid username or password');
  }

  await User.updateLastLogin(normalized);
  const token = createToken(user);

  return {
    token,
    user: {
      id: String(user._id),
      username: user.username,
      role: user.role || 'superadmin',
      allowedModules: modulesForAccount(user.role, user.allowedModules),
      allowedMachineIds: (() => {
        const m = machinesForAccount(user.role, user.allowedMachineIds);
        return m === null ? [] : m;
      })(),
      allowedCameras: (() => {
        const c = camerasForAccount(user.role, user.allowedCameras);
        return c === null ? {} : c;
      })(),
    },
  };
};

const verifyToken = (token) => {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
};

/** Fresh modules from DB (JWT may be stale after superadmin edits modules). */
const getAuthProfile = async (payload) => {
  if (!payload) return null;
  const role = String(payload.role || 'user').trim() || 'user';
  const userId = String(payload.userId || '').trim();
  let storedModules;
  let storedMachines;
  let storedCameras;
  if (userId) {
    const user = await User.findById(userId, role);
    if (user) {
      storedModules = user.allowedModules;
      storedMachines = user.allowedMachineIds;
      storedCameras = user.allowedCameras;
    }
  }
  const machines = machinesForAccount(role, storedMachines);
  const cameras = camerasForAccount(role, storedCameras);
  return {
    id: userId,
    username: payload.username,
    role,
    allowedModules: modulesForAccount(role, storedModules),
    allowedMachineIds: machines === null ? [] : machines,
    allowedCameras: cameras === null ? {} : cameras,
  };
};

module.exports = {
  registerUser,
  loginUser,
  verifyToken,
  getAuthProfile,
  hasAnyUsers,
  isSignupAllowed,
};
