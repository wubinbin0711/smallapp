const STORAGE_KEY = "zdt_session";

function saveSession(session) {
  wx.setStorageSync(STORAGE_KEY, session);
  const app = getApp();
  app.globalData.session = session;
}

function getSession() {
  const app = getApp();
  if (app.globalData.session && app.globalData.session.token) {
    return app.globalData.session;
  }
  const session = wx.getStorageSync(STORAGE_KEY);
  if (session && session.token) {
    app.globalData.session = session;
    return session;
  }
  return null;
}

function clearSession() {
  wx.removeStorageSync(STORAGE_KEY);
  const app = getApp();
  app.globalData.session = null;
}

module.exports = {
  saveSession,
  getSession,
  clearSession
};
