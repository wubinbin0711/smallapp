const cloud = require("wx-server-sdk");
const crypto = require("crypto");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const COLLECTIONS = {
  USERS: "users",
  TENANTS: "tenants",
  ORDERS: "orders",
  SESSIONS: "sessions"
};

const USER_ROLES = {
  PLATFORM_ADMIN: "PLATFORM_ADMIN",
  ADMIN: "ADMIN",
  SUB_ACCOUNT: "SUB_ACCOUNT"
};

const ORDER_STATUS = {
  COMPLETED: "COMPLETED",
  TODO: "TODO",
  OUT_OF_STOCK: "OUT_OF_STOCK",
  IN_PROGRESS: "IN_PROGRESS"
};

const ALL_ROLES = Object.values(USER_ROLES);
const ALL_STATUS = Object.values(ORDER_STATUS);

const SESSION_TTL_HOURS = Number(process.env.SESSION_TTL_HOURS || "24");
const BOOTSTRAP_KEY = process.env.BOOTSTRAP_KEY || "";
const TOKEN_BYTES = 32;

class BizError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const ok = (data) => ({ ok: true, data: data ?? null });
const fail = (error) => ({
  ok: false,
  code: error?.code || 500,
  message: error?.message || "Internal server error"
});

function ensureString(value, fieldName, min = 1, max = 256) {
  if (typeof value !== "string") {
    throw new BizError(400, `${fieldName} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new BizError(400, `${fieldName} length must be ${min}-${max}`);
  }
  return trimmed;
}

function optionalString(value, max = 256) {
  if (value === undefined || value === null) return undefined;
  const str = String(value).trim();
  if (!str) return undefined;
  if (str.length > max) {
    throw new BizError(400, `string length must be <= ${max}`);
  }
  return str;
}

function ensureBoolean(value, fieldName) {
  if (typeof value !== "boolean") {
    throw new BizError(400, `${fieldName} must be a boolean`);
  }
  return value;
}

function ensureEnum(value, fieldName, enumValues) {
  if (!enumValues.includes(value)) {
    throw new BizError(400, `${fieldName} is invalid`);
  }
  return value;
}

function randomToken() {
  return crypto.randomBytes(TOKEN_BYTES).toString("hex");
}

function hashPassword(password) {
  const pwd = ensureString(password, "password", 6, 128);
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.pbkdf2Sync(pwd, salt, 100000, 32, "sha256").toString("hex");
  return `${salt}$${hash}`;
}

function verifyPassword(password, encoded) {
  if (typeof encoded !== "string" || !encoded.includes("$")) return false;
  const pwd = typeof password === "string" ? password : "";
  const [salt, savedHash] = encoded.split("$");
  if (!salt || !savedHash) return false;
  const hash = crypto.pbkdf2Sync(pwd, salt, 100000, 32, "sha256").toString("hex");
  const a = Buffer.from(hash, "utf8");
  const b = Buffer.from(savedHash, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function toPublicUser(user, includePassword = false) {
  return {
    id: user._id,
    account: user.account,
    role: user.role,
    tenantId: user.tenantId || null,
    ownerCode: user.ownerCode || null,
    managerUserId: user.managerUserId || null,
    allowLogin: !!user.allowLogin,
    passwordPlain: includePassword ? user.passwordPlain || "" : undefined,
    createdAt: user.createdAt || null
  };
}

function toPublicOrder(order) {
  return {
    id: order._id,
    tenantId: order.tenantId,
    content: order.content,
    ownerCode: order.ownerCode,
    status: order.status,
    imageFileID: order.imageFileID || null,
    createdByUserId: order.createdByUserId,
    createdAt: order.createdAt || null,
    updatedAt: order.updatedAt || null
  };
}

async function findUserByAccount(account) {
  const result = await db
    .collection(COLLECTIONS.USERS)
    .where({ account })
    .limit(1)
    .get();
  return result.data[0] || null;
}

async function findUserById(userId) {
  if (!userId) return null;
  try {
    const result = await db.collection(COLLECTIONS.USERS).doc(userId).get();
    return result.data || null;
  } catch (_error) {
    return null;
  }
}

async function createSession(user) {
  const token = randomToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  await db.collection(COLLECTIONS.SESSIONS).add({
    data: {
      token,
      userId: user._id,
      role: user.role,
      tenantId: user.tenantId || null,
      managerUserId: user.managerUserId || null,
      createdAt: now,
      expiresAt
    }
  });

  return { token, expiresAt };
}

async function clearSession(token) {
  if (!token) return;
  await db.collection(COLLECTIONS.SESSIONS).where({ token }).remove();
}

async function requireAuth(token) {
  const sessionToken = ensureString(token || "", "token", 16, 256);
  const now = new Date();
  const sessionRes = await db
    .collection(COLLECTIONS.SESSIONS)
    .where({
      token: sessionToken,
      expiresAt: _.gt(now)
    })
    .limit(1)
    .get();

  const session = sessionRes.data[0];
  if (!session) {
    throw new BizError(401, "Session expired, please login again");
  }

  const user = await findUserById(session.userId);
  if (!user) {
    await clearSession(sessionToken);
    throw new BizError(401, "User not found");
  }
  if (!user.allowLogin) {
    await clearSession(sessionToken);
    throw new BizError(403, "Login disabled by platform admin");
  }

  return { sessionToken, session, user };
}

function requireRole(user, roles) {
  if (!roles.includes(user.role)) {
    throw new BizError(403, "Permission denied");
  }
}

function ensureTenant(user) {
  if (!user.tenantId) {
    throw new BizError(400, "Tenant is required");
  }
  return user.tenantId;
}

async function handleAuth(action, payload) {
  if (action === "login") {
    const account = ensureString(payload.account, "account", 3, 64);
    const password = ensureString(payload.password, "password", 6, 128);
    const user = await findUserByAccount(account);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new BizError(401, "Invalid credentials");
    }
    if (!user.allowLogin) {
      throw new BizError(403, "Login disabled by platform admin");
    }
    const session = await createSession(user);
    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: toPublicUser(user, false)
    };
  }

  if (action === "logout") {
    const token = optionalString(payload.token, 256);
    await clearSession(token);
    return { message: "Logged out" };
  }

  if (action === "me") {
    const auth = await requireAuth(payload.token);
    return { user: toPublicUser(auth.user, false) };
  }

  if (action === "bootstrapPlatform") {
    const key = ensureString(payload.key, "key", 8, 256);
    if (!BOOTSTRAP_KEY || key !== BOOTSTRAP_KEY) {
      throw new BizError(403, "Invalid bootstrap key");
    }
    const account = ensureString(payload.account, "account", 3, 64);
    const password = ensureString(payload.password, "password", 6, 128);
    const existing = await findUserByAccount(account);
    if (existing) {
      throw new BizError(409, "Account already exists");
    }

    const now = new Date();
    const createRes = await db.collection(COLLECTIONS.USERS).add({
      data: {
        account,
        passwordHash: hashPassword(password),
        passwordPlain: password,
        role: USER_ROLES.PLATFORM_ADMIN,
        tenantId: null,
        managerUserId: null,
        ownerCode: null,
        allowLogin: true,
        createdAt: now,
        updatedAt: now
      }
    });
    const user = await findUserById(createRes._id);
    return { user: toPublicUser(user, true) };
  }

  throw new BizError(404, "Unknown auth action");
}

async function handlePlatform(action, payload, auth) {
  requireRole(auth.user, [USER_ROLES.PLATFORM_ADMIN]);

  if (action === "listTenants") {
    const res = await db.collection(COLLECTIONS.TENANTS).orderBy("createdAt", "desc").limit(500).get();
    return { tenants: res.data };
  }

  if (action === "listUsers") {
    const tenantId = optionalString(payload.tenantId, 64);
    let query = db.collection(COLLECTIONS.USERS);
    if (tenantId) {
      query = query.where({ tenantId });
    }
    const res = await query.orderBy("createdAt", "desc").limit(1000).get();
    const users = res.data.map((u) => toPublicUser(u, true));
    return { users };
  }

  if (action === "createUser") {
    const account = ensureString(payload.account, "account", 3, 64);
    const password = ensureString(payload.password, "password", 6, 128);
    const role = ensureEnum(payload.role, "role", [USER_ROLES.ADMIN, USER_ROLES.SUB_ACCOUNT]);
    const allowLogin =
      payload.allowLogin === undefined ? true : ensureBoolean(payload.allowLogin, "allowLogin");

    const existing = await findUserByAccount(account);
    if (existing) {
      throw new BizError(409, "Account already exists");
    }

    let tenantId = null;
    let managerUserId = null;
    let ownerCode = null;

    if (role === USER_ROLES.ADMIN) {
      const tenantName = ensureString(payload.tenantName, "tenantName", 2, 128);
      const nowCode = Date.now();
      const random4 = Math.floor(Math.random() * 10000)
        .toString()
        .padStart(4, "0");
      const tenantCode = `tenant-${nowCode}-${random4}`;
      const tenantRes = await db.collection(COLLECTIONS.TENANTS).add({
        data: {
          name: tenantName,
          code: tenantCode,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });
      tenantId = tenantRes._id;
    } else {
      managerUserId = ensureString(payload.managerUserId, "managerUserId", 3, 64);
      const manager = await findUserById(managerUserId);
      if (!manager || manager.role !== USER_ROLES.ADMIN || !manager.tenantId) {
        throw new BizError(400, "managerUserId is invalid");
      }
      tenantId = manager.tenantId;
      ownerCode = optionalString(payload.ownerCode, 8) || "1";
    }

    const now = new Date();
    const createRes = await db.collection(COLLECTIONS.USERS).add({
      data: {
        account,
        passwordHash: hashPassword(password),
        passwordPlain: password,
        role,
        tenantId,
        managerUserId,
        ownerCode,
        allowLogin,
        createdAt: now,
        updatedAt: now
      }
    });

    const created = await findUserById(createRes._id);
    return { user: toPublicUser(created, true) };
  }

  if (action === "setLoginAccess") {
    const userId = ensureString(payload.userId, "userId", 3, 64);
    const allowLogin = ensureBoolean(payload.allowLogin, "allowLogin");
    const target = await findUserById(userId);
    if (!target) {
      throw new BizError(404, "User not found");
    }

    await db.collection(COLLECTIONS.USERS).doc(userId).update({
      data: { allowLogin, updatedAt: new Date() }
    });
    return { message: "Updated" };
  }

  if (action === "updatePassword") {
    const userId = ensureString(payload.userId, "userId", 3, 64);
    const newPassword = ensureString(payload.newPassword, "newPassword", 6, 128);
    const target = await findUserById(userId);
    if (!target) {
      throw new BizError(404, "User not found");
    }
    await db.collection(COLLECTIONS.USERS).doc(userId).update({
      data: {
        passwordHash: hashPassword(newPassword),
        passwordPlain: newPassword,
        updatedAt: new Date()
      }
    });
    return { message: "Password updated" };
  }

  if (action === "deleteUser") {
    const userId = ensureString(payload.userId, "userId", 3, 64);
    if (auth.user._id === userId) {
      throw new BizError(400, "You cannot delete your own account");
    }

    const target = await findUserById(userId);
    if (!target) {
      throw new BizError(404, "User not found");
    }
    if (target.role === USER_ROLES.PLATFORM_ADMIN) {
      throw new BizError(400, "Cannot delete PLATFORM_ADMIN here");
    }

    const removeUserIds = [target._id];
    if (target.role === USER_ROLES.ADMIN) {
      const subRes = await db
        .collection(COLLECTIONS.USERS)
        .where({
          role: USER_ROLES.SUB_ACCOUNT,
          managerUserId: target._id
        })
        .limit(1000)
        .get();
      for (const item of subRes.data) {
        removeUserIds.push(item._id);
      }
    }

    await db.collection(COLLECTIONS.ORDERS).where({ createdByUserId: _.in(removeUserIds) }).remove();
    await db.collection(COLLECTIONS.USERS).where({ _id: _.in(removeUserIds) }).remove();

    return { message: "User deleted" };
  }

  throw new BizError(404, "Unknown platform action");
}

async function handleOrders(action, payload, auth) {
  requireRole(auth.user, [USER_ROLES.ADMIN, USER_ROLES.SUB_ACCOUNT]);
  const tenantId = ensureTenant(auth.user);

  if (action === "list") {
    const where = { tenantId };
    const status = optionalString(payload.status, 32);
    const ownerCode = optionalString(payload.ownerCode, 8);

    if (status) {
      ensureEnum(status, "status", ALL_STATUS);
      where.status = status;
    }
    if (ownerCode) {
      where.ownerCode = ownerCode;
    }
    if (auth.user.role === USER_ROLES.SUB_ACCOUNT) {
      if (!auth.user.managerUserId) {
        throw new BizError(403, "Sub account is not linked to an enterprise manager account");
      }
      where.createdByUserId = auth.user.managerUserId;
    }

    const res = await db.collection(COLLECTIONS.ORDERS).where(where).orderBy("createdAt", "desc").limit(1000).get();
    return { orders: res.data.map((item) => toPublicOrder(item)) };
  }

  if (action === "create") {
    if (auth.user.role !== USER_ROLES.ADMIN) {
      throw new BizError(403, "Only ADMIN can create orders");
    }
    const content = ensureString(payload.content, "content", 1, 20000);
    const ownerCode = ensureString(payload.ownerCode, "ownerCode", 1, 8);
    const status = payload.status ? ensureEnum(payload.status, "status", ALL_STATUS) : ORDER_STATUS.TODO;
    const imageFileID = optionalString(payload.imageFileID, 512) || null;
    const now = new Date();

    const createRes = await db.collection(COLLECTIONS.ORDERS).add({
      data: {
        tenantId,
        content,
        ownerCode,
        status,
        imageFileID,
        createdByUserId: auth.user._id,
        createdAt: now,
        updatedAt: now
      }
    });

    const created = await db.collection(COLLECTIONS.ORDERS).doc(createRes._id).get();
    return { order: toPublicOrder(created.data) };
  }

  if (action === "updateStatus") {
    if (auth.user.role !== USER_ROLES.SUB_ACCOUNT) {
      throw new BizError(403, "Only SUB_ACCOUNT can update order status");
    }
    const orderId = ensureString(payload.orderId, "orderId", 3, 64);
    const status = ensureEnum(payload.status, "status", ALL_STATUS);
    const orderRes = await db.collection(COLLECTIONS.ORDERS).doc(orderId).get().catch(() => ({ data: null }));
    const order = orderRes.data;

    if (!order || order.tenantId !== tenantId) {
      throw new BizError(404, "Order not found");
    }
    if (!auth.user.managerUserId || order.createdByUserId !== auth.user.managerUserId) {
      throw new BizError(403, "You can only update orders created by your enterprise manager account");
    }

    await db.collection(COLLECTIONS.ORDERS).doc(orderId).update({
      data: { status, updatedAt: new Date() }
    });
    return { message: "Order status updated" };
  }

  if (action === "delete") {
    if (auth.user.role !== USER_ROLES.ADMIN) {
      throw new BizError(403, "Only ADMIN can delete orders");
    }
    const orderId = ensureString(payload.orderId, "orderId", 3, 64);
    const orderRes = await db.collection(COLLECTIONS.ORDERS).doc(orderId).get().catch(() => ({ data: null }));
    const order = orderRes.data;
    if (!order || order.tenantId !== tenantId) {
      throw new BizError(404, "Order not found");
    }
    await db.collection(COLLECTIONS.ORDERS).doc(orderId).remove();
    return { message: "Order deleted" };
  }

  throw new BizError(404, "Unknown orders action");
}

exports.main = async (event) => {
  try {
    const moduleName = ensureString(event.module, "module", 1, 32);
    const action = ensureString(event.action, "action", 1, 64);
    const payload = { ...event };

    if (moduleName === "auth") {
      return ok(await handleAuth(action, payload));
    }

    if (moduleName === "platform") {
      const auth = await requireAuth(event.token);
      return ok(await handlePlatform(action, payload, auth));
    }

    if (moduleName === "orders") {
      const auth = await requireAuth(event.token);
      return ok(await handleOrders(action, payload, auth));
    }

    throw new BizError(404, "Unknown module");
  } catch (error) {
    return fail(error);
  }
};
