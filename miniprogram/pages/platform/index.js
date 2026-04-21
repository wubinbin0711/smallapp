const { callApi } = require("../../utils/api");
const { getSession, clearSession } = require("../../utils/session");
const { ROLE_LABEL } = require("../../utils/constants");

const ROLE_OPTIONS = [
  { label: "企业母账号（ADMIN）", value: "ADMIN" },
  { label: "企业子账号（SUB_ACCOUNT）", value: "SUB_ACCOUNT" }
];

Page({
  data: {
    loading: false,
    users: [],
    tenants: [],
    managerOptions: [],
    roleOptions: ROLE_OPTIONS,
    roleIndex: 0,
    account: "",
    password: "",
    tenantName: "",
    ownerCode: "1",
    managerIndex: 0
  },

  onShow() {
    const session = getSession();
    if (!session || !session.token) {
      wx.reLaunch({ url: "/pages/login/index" });
      return;
    }
    if (session.user.role !== "PLATFORM_ADMIN") {
      wx.showToast({ title: "无权限", icon: "none" });
      return;
    }
    this.loadData();
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value });
  },

  onRoleChange(e) {
    this.setData({ roleIndex: Number(e.detail.value) });
  },

  onManagerChange(e) {
    this.setData({ managerIndex: Number(e.detail.value) });
  },

  async loadData() {
    if (this.data.loading) return;
    this.setData({ loading: true });
    try {
      const [usersRes, tenantsRes] = await Promise.all([
        callApi("platform", "listUsers"),
        callApi("platform", "listTenants")
      ]);
      const users = (usersRes.users || []).map((u) => ({
        ...u,
        roleLabel: ROLE_LABEL[u.role] || u.role
      }));
      const managerOptions = users.filter((u) => u.role === "ADMIN");
      this.setData({
        users,
        tenants: tenantsRes.tenants || [],
        managerOptions,
        managerIndex: 0
      });
    } catch (error) {
      wx.showToast({ title: error.message || "加载失败", icon: "none" });
    } finally {
      this.setData({ loading: false });
    }
  },

  async onCreateUser() {
    const role = this.data.roleOptions[this.data.roleIndex].value;
    const payload = {
      account: this.data.account,
      password: this.data.password,
      role
    };

    if (role === "ADMIN") {
      payload.tenantName = this.data.tenantName;
    } else {
      if (!this.data.managerOptions.length) {
        wx.showToast({ title: "先创建母账号", icon: "none" });
        return;
      }
      payload.managerUserId = this.data.managerOptions[this.data.managerIndex].id;
      payload.ownerCode = this.data.ownerCode || "1";
    }

    try {
      await callApi("platform", "createUser", payload);
      wx.showToast({ title: "创建成功", icon: "success" });
      this.setData({
        account: "",
        password: "",
        tenantName: "",
        ownerCode: "1"
      });
      this.loadData();
    } catch (error) {
      wx.showToast({ title: error.message || "创建失败", icon: "none" });
    }
  },

  async onToggleLogin(e) {
    const userId = e.currentTarget.dataset.userid;
    const rawAllowLogin = e.currentTarget.dataset.allowlogin;
    const allowLogin = rawAllowLogin === true || rawAllowLogin === "true";
    try {
      await callApi("platform", "setLoginAccess", { userId, allowLogin: !allowLogin });
      wx.showToast({ title: "已更新", icon: "success" });
      this.loadData();
    } catch (error) {
      wx.showToast({ title: error.message || "更新失败", icon: "none" });
    }
  },

  async onChangePassword(e) {
    const userId = e.currentTarget.dataset.userid;
    const modal = await wx.showModal({
      title: "修改密码",
      editable: true,
      placeholderText: "输入新密码（至少6位）"
    });
    if (!modal.confirm) return;
    const newPassword = (modal.content || "").trim();
    if (newPassword.length < 6) {
      wx.showToast({ title: "密码长度至少6位", icon: "none" });
      return;
    }
    try {
      await callApi("platform", "updatePassword", { userId, newPassword });
      wx.showToast({ title: "密码已更新", icon: "success" });
      this.loadData();
    } catch (error) {
      wx.showToast({ title: error.message || "更新失败", icon: "none" });
    }
  },

  async onDeleteUser(e) {
    const userId = e.currentTarget.dataset.userid;
    const modal = await wx.showModal({
      title: "确认删除",
      content: "删除后不可恢复，确定继续？"
    });
    if (!modal.confirm) return;
    try {
      await callApi("platform", "deleteUser", { userId });
      wx.showToast({ title: "已删除", icon: "success" });
      this.loadData();
    } catch (error) {
      wx.showToast({ title: error.message || "删除失败", icon: "none" });
    }
  },

  async onLogout() {
    const session = getSession();
    try {
      if (session && session.token) {
        await callApi("auth", "logout", { token: session.token }, { withToken: false });
      }
    } catch (_error) {
      // ignore
    } finally {
      clearSession();
      wx.reLaunch({ url: "/pages/login/index" });
    }
  }
});
