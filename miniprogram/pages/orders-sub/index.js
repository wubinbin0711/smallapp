const { callApi } = require("../../utils/api");
const { getSession, clearSession } = require("../../utils/session");
const { STATUS_OPTIONS, STATUS_OPTIONS_NO_ALL, statusLabel } = require("../../utils/constants");

Page({
  data: {
    orders: [],
    statusOptions: STATUS_OPTIONS,
    statusIndex: 0,
    ownerOptions: [{ label: "全部负责人", value: "" }],
    ownerIndex: 0,
    loading: false
  },

  onShow() {
    const session = getSession();
    if (!session || !session.token) {
      wx.reLaunch({ url: "/pages/login/index" });
      return;
    }
    if (session.user.role !== "SUB_ACCOUNT") {
      wx.showToast({ title: "无权限", icon: "none" });
      return;
    }
    this.loadOwnerOptions().then(() => this.loadOrders());
  },

  async loadOwnerOptions() {
    try {
      const data = await callApi("orders", "list", {});
      const unique = Array.from(new Set((data.orders || []).map((o) => o.ownerCode).filter(Boolean)));
      const ownerOptions = [{ label: "全部负责人", value: "" }, ...unique.map((code) => ({ label: code, value: code }))];
      this.setData({ ownerOptions, ownerIndex: 0 });
    } catch (error) {
      wx.showToast({ title: error.message || "加载负责人失败", icon: "none" });
    }
  },

  async loadOrders() {
    if (this.data.loading) return;
    this.setData({ loading: true });
    try {
      const status = this.data.statusOptions[this.data.statusIndex].value;
      const ownerCode = this.data.ownerOptions[this.data.ownerIndex]?.value || "";
      const data = await callApi("orders", "list", {
        status: status || undefined,
        ownerCode: ownerCode || undefined
      });
      const orders = (data.orders || []).map((item) => ({
        ...item,
        statusLabel: statusLabel(item.status)
      }));
      this.setData({ orders });
    } catch (error) {
      wx.showToast({ title: error.message || "加载订单失败", icon: "none" });
    } finally {
      this.setData({ loading: false });
    }
  },

  onStatusChange(e) {
    this.setData({ statusIndex: Number(e.detail.value) }, () => this.loadOrders());
  },

  onOwnerChange(e) {
    this.setData({ ownerIndex: Number(e.detail.value) }, () => this.loadOrders());
  },

  async onUpdateStatus(e) {
    const orderId = e.currentTarget.dataset.orderid;
    const labels = STATUS_OPTIONS_NO_ALL.map((item) => item.label);
    try {
      const selected = await wx.showActionSheet({ itemList: labels });
      const nextStatus = STATUS_OPTIONS_NO_ALL[selected.tapIndex].value;
      await callApi("orders", "updateStatus", { orderId, status: nextStatus });
      wx.showToast({ title: "状态已更新", icon: "success" });
      this.loadOrders();
    } catch (_error) {
      // user canceled or request failed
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
