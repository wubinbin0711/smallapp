const { callApi, getHomeByRole } = require("../../utils/api");
const { saveSession, getSession } = require("../../utils/session");

Page({
  data: {
    account: "",
    password: "",
    loading: false,
    error: "",
    showBootstrap: false,
    bootstrapKey: "",
    bootstrapAccount: "",
    bootstrapPassword: "",
    bootstrapLoading: false
  },

  onShow() {
    const session = getSession();
    if (session && session.user && session.user.role) {
      wx.reLaunch({ url: getHomeByRole(session.user.role) });
    }
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value });
  },

  async onLogin() {
    if (this.data.loading) return;
    this.setData({ loading: true, error: "" });
    try {
      const data = await callApi(
        "auth",
        "login",
        {
          account: this.data.account,
          password: this.data.password
        },
        { withToken: false }
      );
      saveSession({
        token: data.token,
        user: data.user,
        expiresAt: data.expiresAt
      });
      wx.reLaunch({ url: getHomeByRole(data.user.role) });
    } catch (error) {
      this.setData({ error: error.message || "登录失败" });
    } finally {
      this.setData({ loading: false });
    }
  },

  toggleBootstrap() {
    this.setData({ showBootstrap: !this.data.showBootstrap });
  },

  async onBootstrapPlatform() {
    if (this.data.bootstrapLoading) return;
    this.setData({ bootstrapLoading: true, error: "" });
    try {
      await callApi(
        "auth",
        "bootstrapPlatform",
        {
          key: this.data.bootstrapKey,
          account: this.data.bootstrapAccount,
          password: this.data.bootstrapPassword
        },
        { withToken: false }
      );
      wx.showToast({ title: "平台管理员已创建", icon: "success" });
      this.setData({
        showBootstrap: false,
        bootstrapKey: "",
        bootstrapAccount: "",
        bootstrapPassword: ""
      });
    } catch (error) {
      this.setData({ error: error.message || "初始化失败" });
    } finally {
      this.setData({ bootstrapLoading: false });
    }
  }
});
