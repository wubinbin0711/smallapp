const { getSession, clearSession } = require("./session");
const { ROLE_HOME } = require("./constants");

function getHomeByRole(role) {
  return ROLE_HOME[role] || "/pages/login/index";
}

async function callApi(module, action, data = {}, options = {}) {
  const withToken = options.withToken !== false;
  const payload = {
    module,
    action,
    ...data
  };

  if (withToken) {
    const session = getSession();
    if (!session || !session.token) {
      throw new Error("请先登录");
    }
    payload.token = session.token;
  }

  const result = await wx.cloud.callFunction({
    name: "api",
    data: payload
  });

  const body = result.result || {};
  if (!body.ok) {
    if (body.code === 401) {
      clearSession();
      wx.reLaunch({ url: "/pages/login/index" });
    }
    throw new Error(body.message || "请求失败");
  }

  return body.data;
}

module.exports = {
  callApi,
  getHomeByRole
};
