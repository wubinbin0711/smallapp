const { callApi } = require("../../utils/api");
const { getSession, clearSession } = require("../../utils/session");
const { STATUS_OPTIONS, statusLabel } = require("../../utils/constants");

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
    if (session.user.role !== "ADMIN") {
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

  onGoCreate() {
    wx.navigateTo({ url: "/pages/create-order/index" });
  },

  async onDeleteOrder(e) {
    const orderId = e.currentTarget.dataset.orderid;
    const modal = await wx.showModal({
      title: "确认删除",
      content: "删除后不可恢复，确定继续？"
    });
    if (!modal.confirm) return;
    try {
      await callApi("orders", "delete", { orderId });
      wx.showToast({ title: "已删除", icon: "success" });
      this.loadOwnerOptions().then(() => this.loadOrders());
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
